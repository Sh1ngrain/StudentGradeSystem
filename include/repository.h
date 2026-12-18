#ifndef REPOSITORY_H
#define REPOSITORY_H
#include "common.h"
typedef struct sqlite3 sqlite3;
typedef struct
{
    int id, students, courses;
    char time[24], title[128];
} Version;

#define EXAM_LIMIT 200
typedef struct
{
    int id;
    char title[64], day[11];
} Exam;

int listExams(sqlite3 *db, Exam exams[EXAM_LIMIT]);
int archiveExam(sqlite3 *db, int rev, Database *d, const Exam *exam, int reset);
int renameExam(sqlite3 *db, const Exam *exam);
sqlite3 *openStore(const char *key);
void closeStore(sqlite3 *db);
int versions(sqlite3 *db, Version list[20]);
int fetch(sqlite3 *db, int rev, Database *out);
int commit(sqlite3 *db, int rev, const Database *d, const char *title);
#endif

