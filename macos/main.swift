import AppKit
import Network

let appName = "Starsilk: War Across the All"
let port: UInt16 = 47381
let authority = "127.0.0.1:\(port)"
let gameURL = "http://\(authority)/"

final class GameServer {
    private let queue = DispatchQueue(label: "Starsilk HTTP")
    private let listener: NWListener
    private let root: URL
    private var connections: [ObjectIdentifier: NWConnection] = [:]

    init(root: URL) throws {
        self.root = root
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        listener = try NWListener(using: parameters)
    }

    func start(_ status: @escaping (NWListener.State) -> Void) {
        listener.stateUpdateHandler = { state in DispatchQueue.main.async { status(state) } }
        listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
        listener.start(queue: queue)
    }

    func stop() {
        queue.sync {
            listener.cancel()
            for connection in connections.values { connection.cancel() }
            connections.removeAll()
        }
    }

    private func accept(_ connection: NWConnection) {
        guard connections.count < 128 else { connection.cancel(); return }
        let id = ObjectIdentifier(connection)
        connections[id] = connection
        connection.start(queue: queue)
        queue.asyncAfter(deadline: .now() + 15) { [weak self, weak connection] in
            guard let connection, self?.connections[id] === connection else { return }
            self?.finish(connection)
        }
        receive(connection, prefix: Data())
    }

    private func finish(_ connection: NWConnection) {
        connections.removeValue(forKey: ObjectIdentifier(connection))
        connection.cancel()
    }

    private func receive(_ connection: NWConnection, prefix: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, complete, error in
            guard let self, self.connections[ObjectIdentifier(connection)] != nil else { return }
            let bytes = prefix + (data ?? Data())
            if bytes.count > 16384 {
                self.reply(connection, status: "431 Request Header Fields Too Large")
            } else if let end = bytes.range(of: Data([13, 10, 13, 10])) {
                let header = String(decoding: bytes[..<end.lowerBound], as: UTF8.self)
                self.serve(connection, header: header)
            } else if complete || error != nil {
                self.finish(connection)
            } else {
                self.receive(connection, prefix: bytes)
            }
        }
    }

    private func serve(_ connection: NWConnection, header: String) {
        let lines = header.components(separatedBy: "\r\n")
        let request = lines[0].split(separator: " ")
        guard request.count == 3, request[0] == "GET" || request[0] == "HEAD" else {
            reply(connection, status: "405 Method Not Allowed")
            return
        }
        let hosts = lines.dropFirst().compactMap { line -> String? in
            let parts = line.split(separator: ":", maxSplits: 1)
            guard parts.count == 2, parts[0].lowercased() == "host" else { return nil }
            return parts[1].trimmingCharacters(in: .whitespaces)
        }
        guard hosts == [authority], request[1].hasPrefix("/"),
              let path = request[1].split(separator: "?", maxSplits: 1)[0].removingPercentEncoding,
              !path.contains("\0") else {
            reply(connection, status: "400 Bad Request")
            return
        }
        let parts = path.split(separator: "/").map(String.init)
        guard parts.allSatisfy({ !$0.hasPrefix(".") }) else {
            reply(connection, status: "404 Not Found")
            return
        }
        let file = (parts.isEmpty ? ["index.html"] : parts).reduce(root) { $0.appendingPathComponent($1) }
        let resolved = file.resolvingSymlinksInPath()
        guard resolved.path.hasPrefix(root.path + "/"),
              (try? resolved.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true,
              let body = try? Data(contentsOf: resolved, options: .mappedIfSafe) else {
            reply(connection, status: "404 Not Found")
            return
        }
        let types = [
            "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
            "css": "text/css; charset=utf-8", "json": "application/json",
            "glb": "model/gltf-binary", "gltf": "model/gltf+json", "wasm": "application/wasm",
            "png": "image/png", "jpg": "image/jpeg", "webp": "image/webp",
        ]
        reply(connection, status: "200 OK", type: types[file.pathExtension] ?? "application/octet-stream",
              body: body, head: request[0] == "HEAD")
    }

    private func reply(_ connection: NWConnection, status: String, type: String = "text/plain",
                       body: Data = Data(), head: Bool = false) {
        let headers = [
            "HTTP/1.1 \(status)", "Content-Type: \(type)", "Content-Length: \(body.count)",
            "Connection: close", "X-Content-Type-Options: nosniff", "Cache-Control: no-cache", "", "",
        ].joined(separator: "\r\n")
        connection.send(content: Data(headers.utf8) + (head ? Data() : body), completion: .contentProcessed { [weak self] _ in
            self?.finish(connection)
        })
    }
}

final class BraveSession {
    let pid: pid_t
    private let input: FileHandle
    private let output: FileHandle
    private let reader: DispatchSourceRead
    private let child: DispatchSourceProcess
    private var buffer = Data()
    private var sequence = 0
    private var callbacks: [Int: ([String: Any]) -> Void] = [:]
    var onExit: (() -> Void)?
    var onPipeClosed: (() -> Void)?

    init(executable: URL, profile: URL) throws {
        // Route any non-loopback HTTP(S) request to the local server, which
        // rejects proxy requests. Chromium intrinsically bypasses it on loopback.
        let arguments = [
            executable.path, "--user-data-dir=\(profile.path)", "--app=\(gameURL)",
            "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check",
            "--disable-background-mode", "--disable-sync",
            "--proxy-server=http://\(authority)",
        ]
        let pointers = arguments.map { strdup($0) }
        defer { pointers.forEach { free($0) } }
        var argv = pointers + [nil]
        var process: pid_t = 0
        var writeFD: Int32 = -1
        var readFD: Int32 = -1
        let result = spawn_brave(&argv, &process, &writeFD, &readFD)
        guard result == 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(result)) }
        pid = process
        input = FileHandle(fileDescriptor: writeFD, closeOnDealloc: true)
        output = FileHandle(fileDescriptor: readFD, closeOnDealloc: true)
        reader = DispatchSource.makeReadSource(fileDescriptor: readFD, queue: .main)
        child = DispatchSource.makeProcessSource(identifier: process, eventMask: .exit, queue: .main)
        reader.setEventHandler { [weak self] in self?.read() }
        child.setEventHandler { [weak self] in
            var status: Int32 = 0
            _ = waitpid(process, &status, 0)
            self?.onExit?()
        }
        reader.resume()
        child.resume()
    }

    deinit {
        reader.cancel()
        child.cancel()
    }

    func send(_ method: String, _ params: [String: Any] = [:], reply: (([String: Any]) -> Void)? = nil) {
        sequence += 1
        do {
            var bytes = try JSONSerialization.data(withJSONObject: ["id": sequence, "method": method, "params": params])
            bytes.append(0)
            callbacks[sequence] = reply
            try input.write(contentsOf: bytes)
        } catch {
            onPipeClosed?()
        }
    }

    private func read() {
        let bytes = output.availableData
        guard !bytes.isEmpty else { reader.cancel(); onPipeClosed?(); return }
        buffer.append(bytes)
        while let end = buffer.firstIndex(of: 0) {
            let message = try? JSONSerialization.jsonObject(with: buffer[..<end]) as? [String: Any]
            buffer.removeSubrange(...end)
            if let message, let id = message["id"] as? Int {
                callbacks.removeValue(forKey: id)?(message)
            }
        }
    }
}

final class Launcher: NSObject, NSApplicationDelegate {
    private var server: GameServer?
    private var brave: BraveSession?
    private var timer: Timer?
    private var target: String?
    private var focusPending = true
    private var polling = false
    private var quitting = false
    private var deadline = ProcessInfo.processInfo.systemUptime + 35

    func applicationDidFinishLaunching(_ notification: Notification) {
        signal(SIGPIPE, SIG_IGN)
        let menu = NSMenu()
        let app = NSMenuItem()
        menu.addItem(app)
        app.submenu = NSMenu()
        app.submenu?.addItem(withTitle: "Quit \(appName)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        NSApp.mainMenu = menu

        do {
            guard let root = Bundle.main.resourceURL?.appendingPathComponent("Game").resolvingSymlinksInPath(),
                  FileManager.default.fileExists(atPath: root.appendingPathComponent("index.html").path) else {
                throw CocoaError(.fileNoSuchFile)
            }
            let server = try GameServer(root: root)
            self.server = server
            server.start { [weak self] state in
                switch state {
                case .ready: self?.launchBrowser()
                case .failed(let error): self?.fail("The offline server could not start at \(gameURL)", error)
                default: break
                }
            }
        } catch {
            fail("The bundled game could not start.", error)
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        focusPending = true
        focus()
        return false
    }

    private func launchBrowser() {
        let system = URL(fileURLWithPath: "/Applications/Brave Browser.app")
        let local = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Applications/Brave Browser.app")
        let registered = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.brave.Browser")
        guard let executable = ([system, local] + [registered].compactMap { $0 })
            .compactMap({ Bundle(url: $0)?.executableURL })
            .first(where: { FileManager.default.isExecutableFile(atPath: $0.path) }) else {
            fail("Install Brave Browser to open Starsilk.", nil)
            return
        }
        do {
            let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                     appropriateFor: nil, create: true)
            let profile = support.appendingPathComponent("Starsilk War Across the All/BraveProfile")
            try FileManager.default.createDirectory(at: profile, withIntermediateDirectories: true,
                                                    attributes: [.posixPermissions: 0o700])
            let brave = try BraveSession(executable: executable, profile: profile)
            self.brave = brave
            brave.onExit = { [weak self] in self?.browserExited() }
            brave.onPipeClosed = { [weak self] in
                guard let self, self.target == nil, !self.quitting else { return }
                self.fail("Brave did not open the isolated Starsilk window.", nil)
            }
            timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.checkWindow() }
            checkWindow()
        } catch {
            fail("Brave could not start with the Starsilk profile.", error)
        }
    }

    private func checkWindow() {
        guard !quitting else { return }
        if target == nil && ProcessInfo.processInfo.systemUptime > deadline {
            fail("Brave did not open the isolated Starsilk window.", nil)
            return
        }
        guard !polling else { return }
        polling = true
        brave?.send("Target.getTargets") { [weak self] response in
            guard let self else { return }
            self.polling = false
            guard let result = response["result"] as? [String: Any],
                  let targets = result["targetInfos"] as? [[String: Any]], !self.quitting else { return }
            if let target = self.target {
                if !targets.contains(where: { $0["targetId"] as? String == target }) {
                    DispatchQueue.main.async { NSApp.terminate(nil) }
                }
                return
            }
            self.target = targets.first {
                $0["type"] as? String == "page" && $0["url"] as? String == gameURL
            }?["targetId"] as? String
            self.focus()
        }
    }

    private func focus() {
        guard focusPending, let brave, let target else { return }
        focusPending = false
        if let browser = NSRunningApplication(processIdentifier: brave.pid) {
            NSApp.yieldActivation(to: browser)
            browser.activate()
        }
        brave.send("Target.activateTarget", ["targetId": target])
    }

    private func browserExited() {
        brave = nil
        guard !quitting else { return }
        DispatchQueue.main.async { [weak self] in
            if self?.target != nil { NSApp.terminate(nil) }
            else { self?.fail("Brave exited before opening Starsilk.", nil) }
        }
    }

    private func fail(_ message: String, _ error: Error?) {
        guard !quitting else { return }
        timer?.invalidate()
        NSApp.activate()
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = appName
        alert.informativeText = [message, error?.localizedDescription].compactMap { $0 }.joined(separator: "\n\n")
        quitting = true
        alert.runModal()
        quitting = false
        NSApp.terminate(nil)
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        quitting = true
        timer?.invalidate()
        guard let brave else { return .terminateNow }
        brave.send("Browser.close")
        for attempt in 0..<60 {
            let result = waitpid(brave.pid, nil, WNOHANG)
            if result == brave.pid || (result == -1 && errno == ECHILD) { return .terminateNow }
            if attempt == 39 { kill(brave.pid, SIGTERM) }
            Thread.sleep(forTimeInterval: 0.05)
        }
        kill(brave.pid, SIGKILL)
        while waitpid(brave.pid, nil, 0) == -1 && errno == EINTR {}
        return .terminateNow
    }

    func applicationWillTerminate(_ notification: Notification) {
        server?.stop()
    }
}

let delegate = Launcher()
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
