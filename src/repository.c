#include "repository.h"
#include "storage.h"
#include <stdio.h>
#include <string.h>
#ifdef _WIN32
#include <windows.h>
#else
#include <time.h>
#include <unistd.h>
#endif

/* Windows 与 macOS 系统 SQLite 共用的 C 接口子集。 */
typedef struct sqlite3_stmt Stmt;
int sqlite3_open(const char *, sqlite3 **);
int sqlite3_close(sqlite3 *);
int sqlite3_exec(sqlite3 *, const char *, int (*)(void *, int, char **, char **), void *, char **);
int sqlite3_prepare_v2(sqlite3 *, const char *, int, Stmt **, const char **);
int sqlite3_finalize(Stmt *);
int sqlite3_step(Stmt *);
int sqlite3_reset(Stmt *);
int sqlite3_bind_int(Stmt *, int, int);
int sqlite3_bind_text(Stmt *, int, const char *, int, void (*)(void *));
int sqlite3_column_int(Stmt *, int);
const unsigned char *sqlite3_column_text(Stmt *, int);
int sqlite3_column_bytes(Stmt *, int);
enum { ROW = 100, DONE = 101 };

static int run(sqlite3 *db, const char *sql)
{
    return sqlite3_exec(db, sql, NULL, NULL, NULL) == 0;
}

static Stmt *prepare(sqlite3 *db, const char *sql)
{
    Stmt *s = NULL;
    return sqlite3_prepare_v2(db, sql, -1, &s, NULL) == 0 ? s : NULL;
}

static int number(Stmt *s, int pos, int n)
{
    return sqlite3_bind_int(s, pos, n) == 0;
}

static int string(Stmt *s, int pos, const char *p)
{
    return sqlite3_bind_text(s, pos, p, -1, NULL) == 0;
}

static int copy(Stmt *s, int pos, char *dst, size_t cap)
{
    const char *src = (const char *)sqlite3_column_text(s, pos);
    if (!src || strlen(src) >= cap || (int)strlen(src) != sqlite3_column_bytes(s, pos))
        return 0;
    strcpy(dst, src);
    return 1;
}

static int insert(Stmt *s)
{
    return sqlite3_step(s) == DONE && sqlite3_reset(s) == 0;
}

void closeStore(sqlite3 *db)
{
    sqlite3_close(db);
}

int versions(sqlite3 *db, Version list[20])
{
    Stmt *s = prepare(db, "SELECT id,stamp,title,ns,nc FROM history WHERE id>0 ORDER BY id DESC LIMIT 20");
    if (!s)
        return -1;
    int n = 0, rc;
    while ((rc = sqlite3_step(s)) == ROW)
    {
        Version *v = &list[n++];
        v->id = sqlite3_column_int(s, 0);
        v->students = sqlite3_column_int(s, 3);
        v->courses = sqlite3_column_int(s, 4);
        if (!copy(s, 1, v->time, sizeof v->time) || !copy(s, 2, v->title, sizeof v->title))
            break;
    }
    sqlite3_finalize(s);
    return rc == DONE ? n : -1;
}

static int readRows(sqlite3 *db, int rev, Database *d, int type)
{
    const char *sql[] = {
        "SELECT ns,nc FROM history WHERE id=?",
        "SELECT pos,code,name FROM course WHERE rev=? ORDER BY pos",
        "SELECT pos,code,name,gender,room FROM student WHERE rev=? ORDER BY pos",
        "SELECT sid,cid,score FROM enrollment WHERE rev=?"
    };
    Stmt *s = prepare(db, sql[type]);
    int rc = 0, n = 0;
    if (s && number(s, 1, rev))
    {
        while ((rc = sqlite3_step(s)) == ROW)
        {
            int i = sqlite3_column_int(s, 0);
            if (type == 0)
            {
                d->count = i;
                d->courseCount = sqlite3_column_int(s, 1);
                if (i < 0 || i > MAX_STUDENTS || d->courseCount < 0 || d->courseCount > MAX_COURSES)
                    break;
            }
            else if (type == 1)
            {
                if (i != n || i >= d->courseCount)
                    break;
                Course *c = &d->courses[i];
                if (!copy(s, 1, c->id, sizeof c->id) || !copy(s, 2, c->name, sizeof c->name))
                    break;
            }
            else if (type == 2)
            {
                if (i != n || i >= d->count)
                    break;
                Student *a = &d->students[i];
                a->gender = sqlite3_column_int(s, 3);
                if (!copy(s, 1, a->id, sizeof a->id) || !copy(s, 2, a->name, sizeof a->name)
                    || !copy(s, 4, a->className, sizeof a->className))
                    break;
            }
            else
            {
                int j = sqlite3_column_int(s, 1);
                if (i < 0 || i >= d->count || j < 0 || j >= d->courseCount)
                    break;
                d->students[i].scores[j] = sqlite3_column_int(s, 2);
            }
            n++;
        }
    }
    sqlite3_finalize(s);
    int expected[] = {1, d->courseCount, d->count, n};
    return rc == DONE && n == expected[type];
}

int fetch(sqlite3 *db, int rev, Database *out)
{
    initDatabase(out);
    for (int i = 0; i < 4; i++)
        if (!readRows(db, rev, out, i))
            return 0;
    return validateDatabase(out) == STATUS_OK;
}

static int writeRows(sqlite3 *db, int id, const Database *d, const char *title)
{
    Stmt *h = prepare(db, "INSERT INTO history VALUES(?,?,?,?,?)");
    Stmt *c = prepare(db, "INSERT INTO course VALUES(?,?,?,?)");
    Stmt *a = prepare(db, "INSERT INTO student VALUES(?,?,?,?,?,?)");
    Stmt *e = prepare(db, "INSERT INTO enrollment VALUES(?,?,?,?)");
    char timeText[40];
#ifdef _WIN32
    SYSTEMTIME t;
    GetLocalTime(&t);
    snprintf(timeText, sizeof timeText, "%04u-%02u-%02u %02u:%02u:%02u",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
#else
    time_t now = time(NULL);
    struct tm *local = localtime(&now);
    if (!local || !strftime(timeText, sizeof timeText, "%Y-%m-%d %H:%M:%S", local))
        timeText[0] = 0;
#endif
    int ok = h && c && a && e && number(h, 1, id) && timeText[0] && string(h, 2, timeText) && string(h, 3, title)
        && number(h, 4, d->count) && number(h, 5, d->courseCount) && insert(h);
    for (int i = 0; ok && i < d->courseCount; i++)
    {
        const Course *p = &d->courses[i];
        ok = number(c, 1, id) && number(c, 2, i) && string(c, 3, p->id)
            && string(c, 4, p->name) && insert(c);
    }
    for (int i = 0; ok && i < d->count; i++)
    {
        const Student *p = &d->students[i];
        ok = number(a, 1, id) && number(a, 2, i) && string(a, 3, p->id)
            && string(a, 4, p->name) && number(a, 5, p->gender)
            && string(a, 6, p->className) && insert(a);
        for (int j = 0; ok && j < d->courseCount; j++)
            if (p->scores[j] != SCORE_NOT_ENROLLED)
                ok = number(e, 1, id) && number(e, 2, i) && number(e, 3, j)
                    && number(e, 4, p->scores[j]) && insert(e);
    }
    sqlite3_finalize(h);
    sqlite3_finalize(c);
    sqlite3_finalize(a);
    sqlite3_finalize(e);
    return ok;
}

/* 正编号为工作区的自动版本，负编号为独立保留的考试快照。 */
static int trimHistory(sqlite3 *db)
{
    return run(db, "DELETE FROM history WHERE id>0 AND id <= (SELECT max(id)-20 FROM history)");
}

int listExams(sqlite3 *db, Exam exams[EXAM_LIMIT])
{
    Stmt *s = prepare(db, "SELECT id,title,day FROM exams ORDER BY day,id");
    if (!s)
        return -1;
    int n = 0, rc;
    while ((rc = sqlite3_step(s)) == ROW)
    {
        if (n == EXAM_LIMIT)
            break;
        Exam *e = exams + n++;
        e->id = sqlite3_column_int(s, 0);
        if (e->id <= 0 || !copy(s, 1, e->title, sizeof e->title)
            || !copy(s, 2, e->day, sizeof e->day))
            break;
    }
    sqlite3_finalize(s);
    return rc == DONE ? n : -1;
}

static int addArchive(sqlite3 *db, const Database *d, const Exam *exam)
{
    Stmt *s = prepare(db, "INSERT INTO exams(title,day) SELECT ?,? WHERE "
        "(SELECT count(*) FROM exams) < 200");
    int ok = s && string(s, 1, exam->title) && string(s, 2, exam->day) && insert(s);
    sqlite3_finalize(s);
    if (!ok)
        return 0;
    s = prepare(db, "SELECT last_insert_rowid() WHERE changes()=1");
    int id = s && sqlite3_step(s) == ROW ? sqlite3_column_int(s, 0) : 0;
    sqlite3_finalize(s);
    return id > 0 && writeRows(db, -id, d, exam->title);
}

int renameExam(sqlite3 *db, const Exam *exam)
{
    Stmt *s = prepare(db, "UPDATE exams SET title=?,day=? WHERE id=?");
    int ok = s && string(s, 1, exam->title) && string(s, 2, exam->day)
        && number(s, 3, exam->id) && insert(s);
    sqlite3_finalize(s);
    s = prepare(db, "SELECT changes()");
    ok = ok && s && sqlite3_step(s) == ROW && sqlite3_column_int(s, 0) == 1;
    sqlite3_finalize(s);
    return ok;
}

int archiveExam(sqlite3 *db, int rev, Database *d, const Exam *exam, int reset)
{
    if (!run(db, "BEGIN IMMEDIATE"))
        return 0;
    Version list[20];
    int ok = versions(db, list) > 0 && list[0].id == rev && addArchive(db, d, exam);
    if (ok && reset)
    {
        for (int i = 0; i < d->count; i++)
            for (int k = 0; k < d->courseCount; k++)
                if (d->students[i].scores[k] >= 0)
                    d->students[i].scores[k] = SCORE_UNSET;
        ok = rev < 2147483647 && writeRows(db, rev + 1, d, "归档并开始下次考试") && trimHistory(db);
    }
    if (ok && run(db, "COMMIT"))
        return 1;
    run(db, "ROLLBACK");
    return 0;
}

static int setupExams(sqlite3 *db, const char *key)
{
    Stmt *s = prepare(db, "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='exams'");
    int exists = s && sqlite3_step(s) == ROW && sqlite3_column_int(s, 0);
    sqlite3_finalize(s);
    if (exists)
        return 1;
    if (!run(db, "BEGIN IMMEDIATE;CREATE TABLE exams(id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "title TEXT NOT NULL,day TEXT NOT NULL,UNIQUE(day,title))"))
        return 0;

    if (!strcmp(key, "demo") || !strcmp(key, "large"))
    {
        const Exam samples[] = {
            {0, "入学测评", "2026-09-06"}, {0, "九月月考", "2026-09-27"},
            {0, "单元测验", "2026-10-16"}, {0, "期中考试", "2026-11-03"},
            {0, "十一月月考", "2026-11-24"}
        };
        for (int i = 0; i < 5; i++)
        {
            char path[64];
            snprintf(path, sizeof path, "data/%s/%d.dat", !strcmp(key, "large") ? "large" : "samples", i + 1);
            Database d;
            Status status = readDatabase(path, &d);
            if (status == STATUS_FILE_MISSING)
                continue;
            if (status != STATUS_OK || !addArchive(db, &d, samples + i))
            {
                run(db, "ROLLBACK");
                return 0;
            }
        }
    }
    return run(db, "COMMIT");
}

int commit(sqlite3 *db, int rev, const Database *d, const char *title)
{
    if (validateDatabase(d) != STATUS_OK || !run(db, "BEGIN IMMEDIATE"))
        return 0;
    Version list[20];
    int n = versions(db, list);
    if (n >= 0 && (n ? list[0].id : 0) == rev && rev < 2147483647
        && writeRows(db, rev + 1, d, title)
        && trimHistory(db) && run(db, "COMMIT"))
        return 1;
    run(db, "ROLLBACK");
    return 0;
}

sqlite3 *openStore(const char *key)
{
    if (strcmp(key, "demo") && strcmp(key, "main") && strcmp(key, "v2") && strcmp(key, "large"))
        return NULL;
    sqlite3 *db = NULL;
    char path[64];
    snprintf(path, sizeof path, "data/%s.sqlite3", key);
#ifdef _WIN32
    int fresh = GetFileAttributesA(path) == INVALID_FILE_ATTRIBUTES;
#else
    int fresh = access(path, F_OK) != 0;
#endif
    if (sqlite3_open(path, &db) || !run(db, "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=1500;"))
        goto fail;
    if (fresh)
    {
        Database d;
        snprintf(path, sizeof path, "data/%s.dat", key);
        if (readDatabase(path, &d) != STATUS_OK || !run(db,
            "CREATE TABLE history(id INTEGER PRIMARY KEY,stamp TEXT,title TEXT,ns INTEGER,nc INTEGER);"
            "CREATE TABLE course(rev INTEGER REFERENCES history ON DELETE CASCADE,pos INTEGER,"
            "code TEXT,name TEXT,PRIMARY KEY(rev,pos),UNIQUE(rev,code));"
            "CREATE TABLE student(rev INTEGER REFERENCES history ON DELETE CASCADE,pos INTEGER,"
            "code TEXT,name TEXT,gender INTEGER,room TEXT,PRIMARY KEY(rev,pos),UNIQUE(rev,code));"
            "CREATE TABLE enrollment(rev INTEGER REFERENCES history ON DELETE CASCADE,"
            "sid INTEGER,cid INTEGER,score INTEGER NOT NULL CHECK(score BETWEEN -1 AND 100),"
            "PRIMARY KEY(rev,sid,cid),FOREIGN KEY(rev,sid) REFERENCES student ON DELETE CASCADE,"
            "FOREIGN KEY(rev,cid) REFERENCES course ON DELETE CASCADE);"
            "CREATE INDEX course_students ON enrollment(rev,cid);")
            || !commit(db, 0, &d, "初始化成绩库"))
            goto fail;
    }
    if (!setupExams(db, key))
        goto fail;
    return db;
fail:
    closeStore(db);
    return NULL;
}


