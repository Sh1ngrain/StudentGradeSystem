#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
#include <shellapi.h>
#else
#include <unistd.h>
#include <sys/socket.h>
#include <sys/select.h>
#include <netinet/in.h>
#include <signal.h>
#include <strings.h>
#include <time.h>
#include <errno.h>
typedef int SOCKET;
typedef unsigned long long ULONGLONG;
#define INVALID_SOCKET (-1)
#define SOCKET_ERROR (-1)
#define closesocket close
#define _strnicmp strncasecmp
#define _stricmp strcasecmp
static ULONGLONG GetTickCount64(void)
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (ULONGLONG)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}
#endif
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "api.h"

#define HEAD 8192
#define CLIENTS 16
static int sendAll(SOCKET fd, const char *p, int n)
{
    while (n > 0)
    {
        int k = send(fd, p, n, 0);
        if (k <= 0)
            return 0;
        p += k;
        n -= k;
    }
    return 1;
}

static void reply(SOCKET fd, int code, const char *type, const char *data)
{
    char h[1024];
    int n = (int)strlen(data);
    int len = snprintf(h, sizeof h,
        "HTTP/1.1 %d %s\r\nContent-Type: %s; charset=utf-8\r\nContent-Length: %d\r\n"
        "X-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\n"
        "Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\r\n"
        "Connection: close\r\n\r\n", code, code == 200 ? "OK" : "Error", type, n);
    if (sendAll(fd, h, len))
        sendAll(fd, data, n);
}

static void asset(SOCKET fd, const char *path, char *buf)
{
    const char *names[] = {"/index.html", "/style.css", "/app.js", "/icons.js", "/logo.svg",
        "/campus.svg", "/exams.js", "/workspace.css", "/workflows.js", "/exceljs.min.js", "/workflows.css"};
    const char *types[] = {"text/html", "text/css", "text/javascript", "text/javascript",
        "image/svg+xml", "image/svg+xml", "text/javascript", "text/css",
        "text/javascript", "text/javascript", "text/css"};
    if (!strcmp(path, "/"))
        path = names[0];
    for (size_t i = 0; i < sizeof names / sizeof *names; i++)
    {
        if (strcmp(names[i], path))
            continue;
        char file[108];
        snprintf(file, sizeof file, "web%s", path);
        FILE *f = fopen(file, "rb");
        if (!f)
            break;
        size_t n = fread(buf, 1, MAX_REPLY - 1, f);
        int ok = feof(f) && !ferror(f);
        if (fclose(f) != 0 || !ok)
            break;
        buf[n] = 0;
        reply(fd, 200, types[i], buf);
        return;
    }
    reply(fd, 404, "text/plain", "File not found");
}

static int serve(SOCKET fd, char *buf, char *out, const char *host)
{
#ifdef _WIN32
    DWORD timeout = 2500;
#else
    struct timeval timeout = {2, 500000};
#endif
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, (char *)&timeout, sizeof timeout);
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, (char *)&timeout, sizeof timeout);
    int used = 0;
    char *end;
    do
    {
        int n = recv(fd, buf + used, HEAD - used, 0);
        if (n <= 0)
            return 1;
        used += n;
        buf[used] = 0;
        end = strstr(buf, "\r\n\r\n");
    } while (!end && used < HEAD);
    if (!end)
        return 1;
    *end = 0;
    char method[12], path[100], *body = end + 4;
    if (sscanf(buf, "%11s %99s", method, path) != 2)
        return 1;
    int local = 0, custom = 0, len = -1;
    for (char *p = strstr(buf, "\r\n"); p;)
    {
        p += 2;
        char *next = strstr(p, "\r\n");
        if (next)
            *next = 0;
        if (!_strnicmp(p, "Host: ", 6))
            local = !strcmp(p + 6, host);
        if (!_stricmp(p, "X-Grade: 3"))
            custom = 1;
        if (!_strnicmp(p, "Origin: ", 8) &&
            (strncmp(p + 8, "http://", 7) || strcmp(p + 15, host)))
            return 1;
        if (!_strnicmp(p, "Content-Length: ", 16))
        {
            char *tail;
            long num = strtol(p + 16, &tail, 10);
            if (len != -1 || *tail || num < 0 || num > MAX_BODY)
                return 1;
            len = (int)num;
        }
        p = next;
    }
    if (!local)
        return 1;
    if (!strcmp(method, "GET"))
    {
        asset(fd, path, out);
        return 1;
    }
    if (strcmp(method, "POST") || !custom || len < 0)
    {
        reply(fd, 403, "text/plain", "Forbidden");
        return 1;
    }
    int got = used - (int)(body - buf);
    while (got < len)
    {
        int n = recv(fd, body + got, len - got, 0);
        if (n <= 0)
            return 1;
        got += n;
    }
    if (got != len || memchr(body, 0, len))
        return 1;
    body[len] = 0;
    if (!strcmp(path, "/quit"))
    {
        reply(fd, 200, "application/json", "{}");
        return 0;
    }
    char key[12], op[24], extra;
    if (sscanf(path, "/api/%11[a-z0-9]/%23[a-z]%c", key, op, &extra) != 2)
    {
        reply(fd, 404, "text/plain", "Not found");
        return 1;
    }
    int status = request(key, op, body, out);
    reply(fd, status, !strcmp(op, "download") && status == 200 ? "text/plain" : "application/json", out);
    return 1;
}

static void loop(SOCKET server, const char *host, char *buf, char *out)
{
    SOCKET clients[CLIENTS];
    ULONGLONG since[CLIENTS];
    int running = 1;
    for (int i = 0; i < CLIENTS; i++)
        clients[i] = INVALID_SOCKET;
    while (running)
    {
        fd_set reads;
        FD_ZERO(&reads);
        FD_SET(server, &reads);
        int nfds = 0;
#ifndef _WIN32
        nfds = server + 1;
#endif
        for (int i = 0; i < CLIENTS; i++)
            if (clients[i] != INVALID_SOCKET)
            {
                FD_SET(clients[i], &reads);
#ifndef _WIN32
                if (clients[i] >= nfds)
                    nfds = clients[i] + 1;
#endif
            }
        struct timeval tv = {2, 0};
        if (select(nfds, &reads, NULL, NULL, &tv) == SOCKET_ERROR)
        {
#ifndef _WIN32
            if (errno == EINTR)
                continue;
#endif
            break;
        }
        for (int i = 0; i < CLIENTS && running; i++)
        {
            SOCKET s = clients[i];
            if (s == INVALID_SOCKET)
                continue;
            if (FD_ISSET(s, &reads))
                running = serve(s, buf, out, host);
            else if (GetTickCount64() - since[i] < 6000)
                continue;
            closesocket(s);
            clients[i] = INVALID_SOCKET;
        }
        if (running && FD_ISSET(server, &reads))
        {
            SOCKET s = accept(server, NULL, NULL);
            if (s == INVALID_SOCKET)
                continue;
#ifndef _WIN32
            if (s >= FD_SETSIZE) { close(s); continue; }
#endif
            int i = 0;
            while (i < CLIENTS && clients[i] != INVALID_SOCKET)
                i++;
            if (i == CLIENTS)
                closesocket(s);
            else
            {
                clients[i] = s;
                since[i] = GetTickCount64();
            }
        }
    }
    for (int i = 0; i < CLIENTS; i++)
        if (clients[i] != INVALID_SOCKET)
            closesocket(clients[i]);
}

int main(int argc, char **argv)
{
    int test = argc > 1 && !strcmp(argv[1], "--test");
    int port = test ? 17864 : 17863;
#ifdef _WIN32
    wchar_t dir[32768];
    DWORD size = GetModuleFileNameW(NULL, dir, 32768);
    if (!size || size >= 32768 || !wcsrchr(dir, L'\\'))
        return 1;
    *wcsrchr(dir, L'\\') = 0;
    if (!SetCurrentDirectoryW(dir))
        return 1;
#else
    signal(SIGPIPE, SIG_IGN);
#endif
    char url[64];
    snprintf(url, sizeof url, "http://127.0.0.1:%d/", port);
    char host[32];
    snprintf(host, sizeof host, "127.0.0.1:%d", port);
#ifdef _WIN32
    unsigned long hash = 5381;
    for (const wchar_t *p = dir; *p; p++)
        hash = hash * 33u + (unsigned long)*p;
    char name[80];
    snprintf(name, sizeof name, "Local\\ZhixuGrade_%d_%lu", port, hash);
    HANDLE instance = CreateMutexA(NULL, FALSE, name);
    if (!instance)
        return 1;
    if (GetLastError() == ERROR_ALREADY_EXISTS)
    {
        if (argc == 1)
            ShellExecuteA(NULL, "open", url, NULL, NULL, SW_SHOWNORMAL);
        CloseHandle(instance);
        return 0;
    }
    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa))
        return 1;
#endif
    SOCKET server = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
#ifndef _WIN32
    if (server < 0 || server >= FD_SETSIZE)
        return 1;
#endif
    struct sockaddr_in addr = {0};
#ifdef __APPLE__
    addr.sin_len = sizeof addr;
#endif
    addr.sin_family = AF_INET;
    addr.sin_port = htons((unsigned short)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
#ifdef _WIN32
    BOOL exclusive = TRUE;
    setsockopt(server, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, (char *)&exclusive, sizeof exclusive);
#else
    int reuse = 1;
    setsockopt(server, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof reuse);
#endif
    int ready = bind(server, (struct sockaddr *)&addr, sizeof addr) == 0 && listen(server, 16) == 0;
    char *buf = malloc(HEAD + MAX_BODY + 1), *out = malloc(MAX_REPLY);
    if (ready && buf && out)
    {
#ifdef _WIN32
        if (!test && argc == 1)
            ShellExecuteA(NULL, "open", url, NULL, NULL, SW_SHOWNORMAL);
#else
        if (!test)
        {
            printf("知序教务 %s  按 Ctrl+C 退出服务。\n", url);
            fflush(stdout);
            if (argc == 1)
                (void)system("/usr/bin/open http://127.0.0.1:17863/");
        }
#endif
        loop(server, host, buf, out);
    }
    else
    {
        ready = 0;
#ifdef _WIN32
        if (argc == 1)
            MessageBoxW(NULL, L"无法启动，请先退出其他目录的知序教务或检查端口 17863。", L"知序教务", MB_ICONWARNING);
#else
        fprintf(stderr, "启动失败，请检查端口 %d 是否已被占用。\n", port);
#endif
    }
    free(buf);
    free(out);
    closesocket(server);
#ifdef _WIN32
    WSACleanup();
    CloseHandle(instance);
#endif
    return ready ? 0 : 1;
}


