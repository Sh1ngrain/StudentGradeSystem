#include "api.h"
#include "repository.h"
#include "student.h"
#include "course.h"
#include "score.h"
#include "rank.h"
#include "statistics.h"
#include "storage.h"
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct
{
    char *data;
    int n, failed;
} Json;

static void put(Json *j, const char *fmt, ...)
{
    if (j->failed)
        return;
    va_list args;
    va_start(args, fmt);
    int n = vsnprintf(j->data + j->n, MAX_REPLY - j->n, fmt, args);
    va_end(args);
    if (n < 0 || n >= MAX_REPLY - j->n)
        j->failed = 1;
    else
        j->n += n;
}

static void quote(Json *j, const char *s)
{
    put(j, "\"");
    for (; *s; s++)
    {
        if (*s == '"' || *s == '\\')
            put(j, "\\");
        if ((unsigned char)*s < 32)
            put(j, "\\u%04x", (unsigned char)*s);
        else
            put(j, "%c", *s);
    }
    put(j, "\"");
}

static void summary(Json *j, const Statistics *s)
{
    put(j, "{\"count\":%d,\"enrolled\":%d,\"missing\":%d,\"max\":%d,\"min\":%d,"
        "\"pass\":%d,\"good\":%d,\"avg\":%.8f,\"rate\":%.8f,\"dist\":[%d,%d,%d,%d,%d]}",
        s->count, s->enrolledCount, s->missingCount, s->max, s->min, s->passCount,
        s->excellentCount, s->average, s->passRate, s->distribution[0],
        s->distribution[1], s->distribution[2], s->distribution[3], s->distribution[4]);
}

static void overview(Json *j, const Database *d, const char *scope)
{
    Statistics sum = {0};
    double total = 0;
    sum.min = sum.max = -1;
    put(j, "\"courses\":[");
    for (int k = 0; k < d->courseCount; k++)
    {
        const Course *c = &d->courses[k];
        Statistics t;
        if (calculateStatistics(d, scope, c->id, &t) != STATUS_OK)
        {
            j->failed = 1;
            return;
        }
        put(j, "%s{\"id\":\"%s\",\"name\":", k ? "," : "", c->id);
        quote(j, c->name);
        put(j, ",\"s\":");
        summary(j, &t);
        put(j, "}");
        total += t.average * t.count;
        sum.count += t.count;
        sum.enrolledCount += t.enrolledCount;
        sum.missingCount += t.missingCount;
        sum.passCount += t.passCount;
        sum.excellentCount += t.excellentCount;
        if (t.max > sum.max)
            sum.max = t.max;
        if (t.count && (sum.min < 0 || t.min < sum.min))
            sum.min = t.min;
        for (int b = 0; b < 5; b++)
            sum.distribution[b] += t.distribution[b];
    }
    sum.average = sum.count ? total / sum.count : -1;
    sum.passRate = sum.count ? 100.0 * sum.passCount / sum.count : -1;
    put(j, "],\"s\":");
    summary(j, &sum);
}

static int state(char *reply, const Database *d, Version *list, int n, const char *scope)
{
    Json out = {reply, 0, 0}, *j = &out;
    int ranks[MAX_STUDENTS][MAX_COURSES + 1] = {{0}};
    RankEntry entries[MAX_STUDENTS];
    for (int k = 0; k <= d->courseCount; k++)
    {
        int m = k ? rankByCourse(d, scope, d->courses[k-1].id, entries) : rankByAverage(d, scope, entries);
        for (int i = 0; i < m; i++)
            ranks[entries[i].studentIndex][k] = entries[i].rank;
    }
    put(j, "{\"history\":[");
    for (int i = 0; i < n; i++)
    {
        Version *v = list + i;
        put(j, "%s{\"id\":%d,\"time\":", i ? "," : "", v->id);
        quote(j, v->time);
        put(j, ",\"title\":");
        quote(j, v->title);
        put(j, ",\"ns\":%d,\"nc\":%d}", v->students, v->courses);
    }
    put(j, "],");
    overview(j, d, scope);
    put(j, ",\"students\":[");
    const char *rooms[MAX_STUDENTS];
    int nr = 0;
    for (int i = 0; i < d->count; i++)
    {
        const Student *a = &d->students[i];
        int k = 0;
        while (k < nr && strcmp(a->className, rooms[k]))
            k++;
        if (k == nr)
            rooms[nr++] = a->className;
        put(j, "%s{\"id\":\"%s\",\"name\":", i ? "," : "", a->id);
        quote(j, a->name);
        put(j, ",\"room\":");
        quote(j, a->className);
        put(j, ",\"gender\":%d,\"avg\":%.10f,\"total\":%d,\"enrolled\":%d,\"done\":%d,\"scores\":[",
            a->gender, getAverage(d, a), getTotal(d, a), getEnrolledCount(d, a), getRecordedCount(d, a));
        for (int m = 0; m < d->courseCount; m++)
            put(j, "%s%d", m ? "," : "", a->scores[m]);
        put(j, "],\"ranks\":[%d", ranks[i][0]);
        for (int m = 1; m <= d->courseCount; m++)
            put(j, ",%d", ranks[i][m]);
        put(j, "]}");
    }
    put(j, "],\"rooms\":[");
    for (int i = 0; i < nr; i++)
    {
        double avg;
        int complete, count = 0, indexes[MAX_STUDENTS];
        for (int k = 0; k < d->count; k++)
            count += matchesClass(&d->students[k], rooms[i]);
        if (calculateOverallAverage(d, rooms[i], &complete, &avg) != STATUS_OK)
            return 0;
        put(j, "%s{\"name\":", i ? "," : "");
        quote(j, rooms[i]);
        put(j, ",\"count\":%d,\"complete\":%d,\"avg\":%.8f,\"warn\":%d,\"missing\":%d}",
            count, complete, avg, listWarnings(d, rooms[i], indexes), listMissingScores(d, rooms[i], indexes));
    }
    put(j, "]}");
    return !j->failed;
}

static char *take(char **p, char sep)
{
    char *s = *p;
    if (s)
    {
        *p = strchr(s, sep);
        if (*p)
            *(*p)++ = 0;
    }
    return s;
}

static int digits(const char *s)
{
    if (!s || !*s || strlen(s) > 9 || strspn(s, "0123456789") != strlen(s))
        return -100;
    return atoi(s);
}

static Status change(Database *d, char *line)
{
    char *v[7];
    int n = 0;
    while (line && n < 7)
        v[n++] = take(&line, '\t');
    if (line || !n)
        return STATUS_INVALID;
    if (n == 6 && !strcmp(v[0], "student"))
    {
        int g = digits(v[4]);
        if (!isValidId(v[2]) || !isValidName(v[3]) || !isValidClassName(v[5]) || g < 0 || g > 3)
            return STATUS_INVALID;
        if (*v[1])
            return updateStudent(d, v[1], v[2], v[3], g, v[5]);
        Student s = {.gender = g};
        strcpy(s.id, v[2]);
        strcpy(s.name, v[3]);
        strcpy(s.className, v[5]);
        return addStudent(d, &s);
    }
    if (n == 4 && !strcmp(v[0], "course"))
    {
        if (!isValidCourseId(v[2]) || !isValidCourseName(v[3]))
            return STATUS_INVALID;
        if (*v[1])
            return updateCourse(d, v[1], v[2], v[3]);
        Course c;
        strcpy(c.id, v[2]);
        strcpy(c.name, v[3]);
        return addCourse(d, &c);
    }
    if (n == 2 && !strcmp(v[0], "removeStudent"))
        return deleteStudent(d, v[1]);
    if (n == 2 && !strcmp(v[0], "removeCourse"))
        return deleteCourse(d, v[1]);
    if (n == 4 && !strcmp(v[0], "score"))
    {
        int i = findStudentById(d, v[1]), k = findCourseById(d, v[2]);
        if (i < 0 || k < 0)
            return STATUS_NOT_FOUND;
        int enrolled = d->students[i].scores[k] != SCORE_NOT_ENROLLED;
        if (!strcmp(v[3], "-2"))
            return enrolled ? dropCourse(d, v[1], v[2]) : STATUS_OK;
        int x = !strcmp(v[3], "-1") ? -1 : digits(v[3]);
        if (x < -1 || x > 100)
            return STATUS_INVALID;
        if (!enrolled && enrollCourse(d, v[1], v[2]) != STATUS_OK)
            return STATUS_INVALID;
        return x == -1 ? clearScore(d, v[1], v[2]) : setScore(d, v[1], v[2], x);
    }
    return STATUS_INVALID;
}

static int error(char *reply, const char *reason)
{
    snprintf(reply, MAX_REPLY, "{\"error\":\"%s\"}", reason);
    return 400;
}

static int exchange(Database *d, char *body, char *reply, int load)
{
    const char *path = "data/exchange.tmp";
    int ok = 0;
    if (load)
    {
        FILE *f = fopen(path, "wb");
        if (!f)
            return 0;
        size_t len = strlen(body);
        int written = fwrite(body, 1, len, f) == len;
        ok = fclose(f) == 0 && written && readDatabase(path, d) == STATUS_OK;
    }
    else if (saveDatabase(path, d) == STATUS_OK)
    {
        FILE *f = fopen(path, "rb");
        if (f)
        {
            size_t n = fread(reply, 1, MAX_REPLY - 1, f);
            int good = feof(f) && !ferror(f);
            reply[n] = 0;
            ok = fclose(f) == 0 && good;
        }
    }
    remove(path);
    return ok;
}

static int dateValid(const char *date)
{
    int y, m, d;
    if (!date || strlen(date) != 10 || date[4] != '-' || date[7] != '-'
        || strspn(date, "0123456789") != 4 || strspn(date+5, "0123456789") != 2
        || strspn(date+8, "0123456789") != 2 || sscanf(date, "%4d-%2d-%2d", &y, &m, &d) != 3
        || y < 1000 || m < 1 || m > 12 || d < 1)
        return 0;
    int days[] = {0,31,28,31,30,31,30,31,31,30,31,30,31};
    if (y % 4 == 0 && (y % 100 || y % 400 == 0))
        days[2]++;
    return d <= days[m];
}

static double median(const int hist[101], int n)
{
    if (!n)
        return -1;
    int left = -1, seen = 0;
    for (int i = 0; i <= 100; i++)
    {
        seen += hist[i];
        if (left < 0 && seen > (n - 1) / 2)
            left = i;
        if (seen > n / 2)
            return (left + i) / 2.0;
    }
    return -1;
}

static void point(Json *j, const Database *d, const Exam *exam, const char *scope,
    const char *student, const char *course)
{
    int k = *course ? findCourseById(d, course) : -1;
    int hist[101] = {0};
    int n = 0, sum = 0, pass = 0, good = 0, pending = 0, size = 0;
    double personal = -1;
    for (int i = 0; i < d->count; i++)
    {
        const Student *a = d->students + i;
        if (*student && !strcmp(a->id, student))
            personal = !*course ? getAverage(d, a) : k >= 0 ? a->scores[k] : -2;
        if (!matchesClass(a, scope))
            continue;
        size++;
        for (int c = 0; c < d->courseCount; c++)
        {
            if (*course && c != k)
                continue;
            int x = a->scores[c];
            pending += x == SCORE_UNSET;
            if (x < 0)
                continue;
            n++;
            hist[x]++;
            sum += x;
            pass += x >= 60;
            good += x >= 90;
        }
    }
    put(j, "{\"id\":%d,\"title\":", exam->id);
    quote(j, exam->title);
    put(j, ",\"day\":");
    quote(j, exam->day);
    put(j, ",\"size\":%d,\"count\":%d,\"pending\":%d,\"avg\":%.6f,\"median\":%.1f,"
        "\"rate\":%.6f,\"excellent\":%.6f,\"personal\":%.6f}", size, n, pending,
        n ? (double)sum / n : -1, median(hist, n), n ? 100.0 * pass / n : -1,
        n ? 100.0 * good / n : -1, personal);
}

static int trend(sqlite3 *db, const Database *d, char *body, char *reply)
{
    const char *scope = take(&body, '\n');
    const char *student = take(&body, '\n');
    const char *course = body;
    if (!scope || !student || !course || (*scope && (*scope != '@' || !isValidClassName(scope+1)))
        || (*student && !isValidId(student)) || (*course && !isValidCourseId(course)))
        return error(reply, "查询条件无效");
    scope = *scope ? scope + 1 : NULL;
    Exam exams[EXAM_LIMIT];
    int n = listExams(db, exams);
    if (n < 0)
        return error(reply, "无法读取考试列表");
    Json j = {reply, 0, 0};
    put(&j, "[");
    for (int i = 0; i < n; i++)
    {
        Database past;
        if (!fetch(db, -exams[i].id, &past))
            return error(reply, "历史考试数据异常");
        point(&j, &past, &exams[i], scope, student, course);
        put(&j, ",");
    }
    Exam current = {0, "本次", ""};
    point(&j, d, &current, scope, student, course);
    put(&j, "]");
    return j.failed ? error(reply, "无法生成历史趋势") : 200;
}

static int handle(sqlite3 *db, const char *action, char *body, char *reply)
{
    Database d;
    Version list[20];
    int n = versions(db, list);
    if (n < 1 || !fetch(db, list[0].id, &d))
        return error(reply, "数据库异常，已停止写入。请检查 data 目录。");
    if (!strcmp(action, "state"))
    {
        const char *scope = *body == '@' ? body + 1 : NULL;
        if (scope && !isValidClassName(scope))
            return error(reply, "班级名称无效");
        return state(reply, &d, list, n, scope) ? 200 : error(reply, "生成统计数据失败");
    }
    int rev = digits(take(&body, '\n'));
    if (rev != list[0].id)
        return error(reply, "数据已更新，请刷新页面后重试，当前修改未写入。");
    if (!strcmp(action, "download"))
        return exchange(&d, NULL, reply, 0) ? 200 : error(reply, "生成文件失败");
    if (!body || !*body)
        return error(reply, "请求内容为空");
    if (!strcmp(action, "trend"))
        return trend(db, &d, body, reply);
    if (!strcmp(action, "archive") || !strcmp(action, "rename"))
    {
        int id = digits(take(&body, '\n'));
        const char *day = take(&body, '\n');
        if (id < 0 || !dateValid(day) || !body || !isValidCourseName(body))
            return error(reply, "考试名称或日期不正确");
        Exam e = {.id = id};
        strcpy(e.day, day);
        strcpy(e.title, body);
        if (!strcmp(action, "archive"))
        {
            int recorded = 0;
            for (int i = 0; i < d.count && !recorded; i++)
                recorded = getRecordedCount(&d, &d.students[i]) > 0;
            if (!recorded)
                return error(reply, "请先录入至少一条成绩");
            if (id > 1 || !archiveExam(db, rev, &d, &e, id))
                return error(reply, "归档未完成，请检查同日重名或 200 次考试容量限制");
        }
        else if (!renameExam(db, &e))
            return error(reply, "修改失败，请检查考试编号和同日重名");
        strcpy(reply, "{\"ok\":true}");
        return 200;
    }
    if (!strcmp(action, "past") || !strcmp(action, "export") || !strcmp(action, "recall"))
    {
        int id = digits(take(&body, '\n'));
        if (id <= 0 || !fetch(db, -id, &d))
            return error(reply, "找不到指定考试");
        if (!strcmp(action, "export"))
            return exchange(&d, NULL, reply, 0) ? 200 : error(reply, "导出失败");
        if (!strcmp(action, "past"))
        {
            const char *scope = body && *body == '@' ? body + 1 : NULL;
            if (scope && !isValidClassName(scope))
                return error(reply, "班级名称无效");
            return state(reply, &d, list, n, scope) ? 200 : error(reply, "无法读取考试明细");
        }
        if (!commit(db, rev, &d, "从考试档案载入"))
            return error(reply, "无法载入，请刷新重试");
        strcpy(reply, "{\"ok\":true}");
        return 200;
    }
    char title[128];
    if (!strcmp(action, "restore"))
    {
        int id = digits(body);
        if (id < 1 || !fetch(db, id, &d))
            return error(reply, "历史版本不可用");
        snprintf(title, sizeof title, "恢复到版本 %d", id);
    }
    else if (!strcmp(action, "import"))
    {
        if (!exchange(&d, body, reply, 1))
            return error(reply, "文件格式或数据有误，请选择完整的 SGMS 2 文件");
        strcpy(title, "导入成绩库");
    }
    else if (!strcmp(action, "edit"))
    {
        char *label = take(&body, '\n');
        if (!isValidCourseName(label) || !body || !*body)
            return error(reply, "修改内容无效");
        strcpy(title, label);
        int row = 0;
        while (body)
        {
            Status st = change(&d, take(&body, '\n'));
            row++;
            if (st != STATUS_OK)
            {
                const char *msg = st == STATUS_DUPLICATE ? "学号或课程编号重复" :
                    st == STATUS_FULL ? "已达到容量上限" :
                    st == STATUS_NOT_FOUND ? "找不到学生或课程" :
                    "编号、字段长度或成绩不合法";
                snprintf(reply, MAX_REPLY, "{\"error\":\"第 %d 项%s，整批未保存\"}", row, msg);
                return 400;
            }
        }
    }
    else
        return error(reply, "操作无效");
    if (!commit(db, rev, &d, title))
        return error(reply, "保存失败，请检查文件权限或刷新后重试");
    strcpy(reply, "{\"ok\":true}");
    return 200;
}

int request(const char *key, const char *action, char *body, char *reply)
{
    sqlite3 *db = openStore(key);
    if (!db)
        return error(reply, "无法打开成绩库，请检查 data 文件夹及访问权限");
    int code = handle(db, action, body, reply);
    closeStore(db);
    return code;
}

