#ifndef SGMS_STORAGE_H
#define SGMS_STORAGE_H
#include "common.h"
Status readDatabase(const char *path, Database *out);
Status saveDatabase(const char *path, const Database *db);
#endif
