@echo off
setlocal
cd /d "%~dp0"
if not exist build mkdir build
dlltool -d winsqlite3.def -l build\libwinsqlite3.a || exit /b 1
gcc -std=c11 -Wall -Wextra -Wpedantic -Werror -O2 -Iinclude src\*.c -o GradeSystem.exe -static -mwindows -Lbuild -lwinsqlite3 -lws2_32 -lshell32 -Wl,--stack,8388608 || exit /b 1
echo GradeSystem.exe built successfully.

