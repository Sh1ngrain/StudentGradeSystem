#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
xcrun clang -std=c11 -O2 -Wall -Wextra -Wpedantic -Iinclude src/*.c -lsqlite3 -o build/GradeSystem-local
echo '已生成 build/GradeSystem-local，运行 sh Start-Mac.command 即可启动。'
