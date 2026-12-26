// What starts first in Leech.app. It only runs launch.sh, since Apple's signing tools want a program here, not a script.
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

int main(int argc, char **argv) {
    char found[PATH_MAX], here[PATH_MAX], script[PATH_MAX + 32];
    uint32_t size = sizeof found;
    if (_NSGetExecutablePath(found, &size) != 0 || !realpath(found, here)) return 1;
    *strrchr(here, '/') = 0;
    snprintf(script, sizeof script, "%s/../Resources/launch.sh", here);
    char **args = calloc(argc + 2, sizeof *args);
    if (!args) return 1;
    args[0] = "sh";
    args[1] = script;
    for (int i = 1; i < argc; i++) args[i + 1] = argv[i];
    execv("/bin/sh", args);
    perror("leech");
    return 1;
}
