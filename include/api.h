#ifndef API_H
#define API_H
#define MAX_BODY 1048576
#define MAX_REPLY 2097152
int request(const char *key, const char *action, char *body, char *reply);
#endif

