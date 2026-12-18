#include <errno.h>
#include <stdio.h>
#include <string.h>

#include "storage.h"

#ifdef _WIN32
#include <windows.h>
#endif

#define FILE_VERSION 2

/* 单行缓冲：文件规定每行最多 512 字节（含换行与 NUL）。 */
#define LINE_CAP 512
/* 一行最多字段数：S 行 = 5 + MAX_COURSES；多留 1 个用于探测“字段过多”。 */
#define FIELDS_MAX (MAX_COURSES + 6)

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

static Status discardTemporary(const char *path)
{
    errno = 0;
    if (remove(path) != 0 && errno != ENOENT) {
        return STATUS_RECOVERY_REQUIRED;
    }
    return STATUS_IO;
}

typedef enum {
    LINE_OK = 0,
    LINE_EOF,
    LINE_TOO_LONG,
    LINE_BAD
} LineResult;

/* 按字节读取一行：剥离 LF 与 CR，拒绝 NUL 字节与超长行。
 * 不返回未终止的行；EOF 前无换行的最后一行按正常行处理。 */
static LineResult readLineFile(FILE *fp, char *buf, size_t cap)
{
    size_t len = 0;
    int c;

    for (;;) {
        c = fgetc(fp);
        if (c == EOF) {
            if (ferror(fp)) {
                return LINE_BAD;
            }
            if (len == 0) {
                return LINE_EOF;
            }
            buf[len] = '\0';
            if (len > 0 && buf[len - 1] == '\r') {
                buf[len - 1] = '\0';
            }
            return LINE_OK;
        }
        if (c == '\0') {
            return LINE_BAD;
        }
        if (c == '\n') {
            break;
        }
        if (len + 3 > cap) {      /* 正式内容至多 510 字节，加 LF 与 NUL 恰为 512 */
            int d;

            while ((d = fgetc(fp)) != EOF && d != '\n') {
                /* 丢弃超长行剩余部分 */
            }
            return LINE_TOO_LONG;
        }
        buf[len++] = (char)c;
    }
    buf[len] = '\0';
    if (len > 0 && buf[len - 1] == '\r') {
        buf[len - 1] = '\0';
    }
    return LINE_OK;
}

/* 按 TAB 就地切分（保留空字段）。字段数超过 maxFields 时返回 -1。 */
static int splitFields(char *line, char *fields[], int maxFields)
{
    int n = 0;
    char *p = line;

    for (;;) {
        if (n == maxFields) {
            return -1;
        }
        fields[n++] = p;
        p = strchr(p, '\t');
        if (p == NULL) {
            break;
        }
        *p = '\0';
        p++;
    }
    return n;
}

/* 严格十进制整数：可选负号，仅数字，最多 6 位；拒绝空白、+、尾随字符。 */
static int parseStrictInt(const char *s, long *out)
{
    long value = 0;
    int negative = 0;
    int i = 0;
    int digits = 0;

    if (s == NULL || out == NULL || s[0] == '\0') {
        return 0;
    }
    if (s[0] == '-') {
        negative = 1;
        i = 1;
        if (s[1] == '\0') {
            return 0;
        }
    }
    for (; s[i] != '\0'; i++) {
        if (s[i] < '0' || s[i] > '9') {
            return 0;
        }
        if (++digits > 6) {
            return 0;
        }
        value = value * 10 + (s[i] - '0');
    }
    *out = negative ? -value : value;
    return 1;
}

/* 成绩合法性：-2 未选、-1 已选未录入、0..100 合法成绩。 */
static int isFileScoreInRange(long v)
{
    return v >= SCORE_NOT_ENROLLED && v <= 100;
}

static void copyField(char *dst, size_t cap, const char *src)
{
    size_t n;

    if (dst == NULL || cap == 0 || src == NULL) {
        return;
    }
    n = strlen(src);
    if (n >= cap) {
        n = cap - 1;
    }
    memcpy(dst, src, n);
    dst[n] = '\0';
}

/* ------------------------------------------------------------------ */
/* 解析：读文件 → 候选库 → 完整校验                                    */
/* ------------------------------------------------------------------ */

Status readDatabase(const char *path, Database *out)
{
    FILE *fp;
    char line[LINE_CAP];
    char *f[FIELDS_MAX];
    long v;
    int nf;
    LineResult lr;
    Status result = STATUS_CORRUPT;
    int courseCount;
    int studentCount;

    if (path == NULL || out == NULL) {
        return STATUS_INVALID;
    }
    errno = 0;
    fp = fopen(path, "rb");
    if (fp == NULL) {
        return errno == ENOENT ? STATUS_FILE_MISSING : STATUS_IO;
    }
    initDatabase(out);

    /* 1) 魔数与版本 */
    lr = readLineFile(fp, line, sizeof line);
    if (lr != LINE_OK) {
        goto done;
    }
    nf = splitFields(line, f, FIELDS_MAX);
    if (nf != 2 || strcmp(f[0], "SGMS") != 0) {
        goto done;
    }
    if (!parseStrictInt(f[1], &v)) {
        goto done;
    }
    if (v != FILE_VERSION) {
        result = STATUS_VERSION;
        goto done;
    }

    /* 2) 课程段 */
    lr = readLineFile(fp, line, sizeof line);
    if (lr != LINE_OK) {
        goto done;
    }
    nf = splitFields(line, f, FIELDS_MAX);
    if (nf != 2 || strcmp(f[0], "COURSES") != 0) {
        goto done;
    }
    if (!parseStrictInt(f[1], &v) || v < 0 || v > MAX_COURSES) {
        goto done;
    }
    courseCount = (int)v;

    for (int i = 0; i < courseCount; i++) {
        lr = readLineFile(fp, line, sizeof line);
        if (lr != LINE_OK) {
            goto done;
        }
        nf = splitFields(line, f, FIELDS_MAX);
        if (nf != 3 || strcmp(f[0], "C") != 0) {
            goto done;
        }
        if (!isValidCourseId(f[1]) || !isValidCourseName(f[2])) {
            goto done;
        }
        out->courseCount = i;
        if (findCourseById(out, f[1]) >= 0) {   /* 重复课程编号 */
            goto done;
        }
        copyField(out->courses[i].id, COURSE_ID_CAP, f[1]);
        copyField(out->courses[i].name, COURSE_NAME_CAP, f[2]);
        out->courseCount = i + 1;
    }

    /* 3) 学生段 */
    lr = readLineFile(fp, line, sizeof line);
    if (lr != LINE_OK) {
        goto done;
    }
    nf = splitFields(line, f, FIELDS_MAX);
    if (nf != 2 || strcmp(f[0], "STUDENTS") != 0) {
        goto done;
    }
    if (!parseStrictInt(f[1], &v) || v < 0 || v > MAX_STUDENTS) {
        goto done;
    }
    studentCount = (int)v;

    for (int i = 0; i < studentCount; i++) {
        Student *s = &out->students[i];

        lr = readLineFile(fp, line, sizeof line);
        if (lr != LINE_OK) {
            goto done;
        }
        nf = splitFields(line, f, FIELDS_MAX);
        if (nf != 5 + courseCount) {            /* 字段数必须精确匹配 */
            goto done;
        }
        if (strcmp(f[0], "S") != 0) {
            goto done;
        }
        if (!isValidId(f[1]) || !isValidName(f[2]) || !isValidClassName(f[4])) {
            goto done;
        }
        if (!parseStrictInt(f[3], &v) || !isValidGender((Gender)v)) {
            goto done;
        }
        out->count = i;
        if (findStudentById(out, f[1]) >= 0) {  /* 重复学号 */
            goto done;
        }
        copyField(s->id, ID_CAP, f[1]);
        copyField(s->name, NAME_CAP, f[2]);
        s->gender = (Gender)v;
        copyField(s->className, CLASS_CAP, f[4]);

        for (int k = 0; k < courseCount; k++) {
            long score;

            if (!parseStrictInt(f[5 + k], &score) ||
                !isFileScoreInRange(score)) {
                goto done;
            }
            s->scores[k] = (int)score;
        }
        out->count = i + 1;
    }

    /* 4) END 行 */
    lr = readLineFile(fp, line, sizeof line);
    if (lr != LINE_OK) {
        goto done;
    }
    nf = splitFields(line, f, FIELDS_MAX);
    if (nf != 1 || strcmp(f[0], "END") != 0) {
        goto done;
    }

    /* 5) END 之后只允许空行 */
    for (;;) {
        lr = readLineFile(fp, line, sizeof line);
        if (lr == LINE_EOF) {
            break;
        }
        if (lr != LINE_OK || line[0] != '\0') {
            goto done;
        }
    }

    /* 6) 交叉校验（容量、唯一性、未使用槽位必须为 -2 等） */
    if (validateDatabase(out) != STATUS_OK) {
        goto done;
    }
    result = STATUS_OK;

done:
    if (ferror(fp)) {
        result = STATUS_IO;
    }
    if (fclose(fp) != 0) {
        result = STATUS_IO;
    }
    return result;
}

/* ------------------------------------------------------------------ */
/* 写入：完整写出一个文件（不做替换）                                   */
/* ------------------------------------------------------------------ */

static Status writeDatabase(const char *path, const Database *db)
{
    FILE *fp;
    int bad = 0;

    errno = 0;
    fp = fopen(path, "wbx");
    if (fp == NULL) {
        return errno == EEXIST ? STATUS_RECOVERY_REQUIRED : STATUS_IO;
    }
    if (fprintf(fp, "SGMS\t%d\n", FILE_VERSION) < 0) {
        bad = 1;
    }
    if (!bad && fprintf(fp, "COURSES\t%d\n", db->courseCount) < 0) {
        bad = 1;
    }
    for (int i = 0; !bad && i < db->courseCount; i++) {
        if (fprintf(fp, "C\t%s\t%s\n",
                    db->courses[i].id, db->courses[i].name) < 0) {
            bad = 1;
        }
    }
    if (!bad && fprintf(fp, "STUDENTS\t%d\n", db->count) < 0) {
        bad = 1;
    }
    for (int i = 0; !bad && i < db->count; i++) {
        const Student *s = &db->students[i];

        if (fprintf(fp, "S\t%s\t%s\t%d\t%s",
                    s->id, s->name, (int)s->gender, s->className) < 0) {
            bad = 1;
            break;
        }
        for (int k = 0; k < db->courseCount; k++) {
            if (fprintf(fp, "\t%d", s->scores[k]) < 0) {
                bad = 1;
                break;
            }
        }
        if (!bad && fputc('\n', fp) == EOF) {
            bad = 1;
        }
    }
    if (!bad && fputs("END\n", fp) == EOF) {
        bad = 1;
    }
    if (!bad && fflush(fp) != 0) {
        bad = 1;
    }
    if (fclose(fp) != 0) {      /* 关闭也检查：缓冲刷盘失败在 fclose 报告 */
        bad = 1;
    }
    if (bad) {
        return discardTemporary(path);
    }
    return STATUS_OK;
}


Status saveDatabase(const char *path, const Database *db)
{
    char tmp[128];
    if (validateDatabase(db) != STATUS_OK || strlen(path) > sizeof tmp - 6)
        return STATUS_INVALID;
    snprintf(tmp, sizeof tmp, "%s.tmp", path);
    Status st = writeDatabase(tmp, db);
    if (st != STATUS_OK)
        return st;
#ifdef _WIN32
    if (!MoveFileExA(tmp, path, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH))
#else
    if (rename(tmp, path) != 0)
#endif
        return discardTemporary(tmp);
    return STATUS_OK;
}
