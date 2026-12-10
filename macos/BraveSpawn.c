#include <errno.h>
#include <fcntl.h>
#include <spawn.h>
#include <unistd.h>

extern char **environ;

// Chromium reserves fds 3 and 4 for the private DevTools pipe.
int spawn_brave(char *const argv[], pid_t *pid, int *to_browser, int *from_browser) {
    int input[2] = {-1, -1}, output[2] = {-1, -1};
    int child_input = -1, child_output = -1, result;
    posix_spawn_file_actions_t actions;
    if (pipe(input) || pipe(output)) { result = errno; goto done; }
    child_input = fcntl(input[0], F_DUPFD_CLOEXEC, 10);
    child_output = fcntl(output[1], F_DUPFD_CLOEXEC, 10);
    if (child_input < 0 || child_output < 0) { result = errno; goto done; }

    result = posix_spawn_file_actions_init(&actions);
    if (result) goto done;
    for (int fd = 0; fd < 2; ++fd) {
        if (!result) result = posix_spawn_file_actions_addclose(&actions, input[fd]);
        if (!result) result = posix_spawn_file_actions_addclose(&actions, output[fd]);
    }
    if (!result) result = posix_spawn_file_actions_adddup2(&actions, child_input, 3);
    if (!result) result = posix_spawn_file_actions_adddup2(&actions, child_output, 4);
    if (!result) result = posix_spawn_file_actions_addopen(&actions, 0, "/dev/null", O_RDONLY, 0);
    if (!result) result = posix_spawn_file_actions_addopen(&actions, 1, "/dev/null", O_WRONLY, 0);
    if (!result) result = posix_spawn_file_actions_addopen(&actions, 2, "/dev/null", O_WRONLY, 0);
    if (!result) result = posix_spawn(pid, argv[0], &actions, NULL, argv, environ);
    posix_spawn_file_actions_destroy(&actions);

    if (!result) {
        *to_browser = input[1];
        *from_browser = output[0];
        input[1] = output[0] = -1;
    }
done:
    if (child_input >= 0) close(child_input);
    if (child_output >= 0) close(child_output);
    for (int fd = 0; fd < 2; ++fd) {
        if (input[fd] >= 0) close(input[fd]);
        if (output[fd] >= 0) close(output[fd]);
    }
    return result;
}
