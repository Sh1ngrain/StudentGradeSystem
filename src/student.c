/*
 * student.c -- 学生基本信息增删改查与组合查询（V3.3，负责成员：B）
 *
 * 接口声明见 include/student.h，功能与业务规则见 README.md：
 *  - 只操作 Database 中的 Student，不涉及课程/成绩的业务规则（选课由 C 负责）；
 *  - 新增学生只采纳基本信息，所有 scores 置 -2；
 *  - 修改学号保留全部课程成绩，参数允许与当前记录字段互为别名；
 *  - 删除学生数组前移，count 减一；
 *  - 组合查询条件按 AND 组合，课程条件区分 -2（未选）与 -1（已选未录入）。
 * 本模块不读 stdin、不打印菜单、不自行保存。
 */
#include <string.h>

#include "student.h"

/* ------------------------------------------------------------------ */
/* 内部工具                                                            */
/* ------------------------------------------------------------------ */

/* 有界复制：src 必须有效；结果始终 NUL 结尾，超长时按接口约定不应发生截断，
 * 调用方已用 isValid* 校验过容量，这里只做防御性处理。 */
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

/* 重置一个学生槽位：字段清空、成绩全部 -2。 */
static void resetStudent(Student *s)
{
    if (s == NULL) {
        return;
    }
    memset(s, 0, sizeof *s);
    for (int i = 0; i < MAX_COURSES; i++) {
        s->scores[i] = SCORE_NOT_ENROLLED;
    }
}

/* 计数是否处于合法范围（防止调用方传入被破坏的库）。 */
static int isCountSane(int count, int limit)
{
    return count >= 0 && count <= limit;
}

/* ------------------------------------------------------------------ */
/* 新增                                                                */
/* ------------------------------------------------------------------ */

Status addStudent(Database *db, const Student *student)
{
    Student *slot;

    if (db == NULL || student == NULL) {
        return STATUS_INVALID;
    }
    if (!isCountSane(db->count, MAX_STUDENTS)) {
        return STATUS_INVALID;
    }
    if (!isValidId(student->id) ||
        !isValidName(student->name) ||
        !isValidGender(student->gender) ||
        !isValidClassName(student->className)) {
        return STATUS_INVALID;
    }
    if (db->count >= MAX_STUDENTS) {
        return STATUS_FULL;
    }
    if (findStudentById(db, student->id) >= 0) {
        return STATUS_DUPLICATE;
    }

    slot = &db->students[db->count];
    resetStudent(slot);
    copyField(slot->id, ID_CAP, student->id);
    copyField(slot->name, NAME_CAP, student->name);
    slot->gender = student->gender;
    copyField(slot->className, CLASS_CAP, student->className);
    db->count++;
    return STATUS_OK;
}

/* ------------------------------------------------------------------ */
/* 修改                                                                */
/* ------------------------------------------------------------------ */

Status updateStudent(Database *db, const char *oldId,
    const char *newId, const char *name, Gender gender, const char *className)
{
    char idBuf[ID_CAP];
    char nameBuf[NAME_CAP];
    char classBuf[CLASS_CAP];
    int index;
    int other;

    if (db == NULL || oldId == NULL || newId == NULL ||
        name == NULL || className == NULL) {
        return STATUS_INVALID;
    }
    if (!isCountSane(db->count, MAX_STUDENTS)) {
        return STATUS_INVALID;
    }
    /* 先完成全部校验，再一次性提交；校验阶段不写数据库，故可安全接受别名。 */
    if (!isValidId(newId) ||
        !isValidName(name) ||
        !isValidGender(gender) ||
        !isValidClassName(className)) {
        return STATUS_INVALID;
    }
    index = findStudentById(db, oldId);
    if (index < 0) {
        return STATUS_NOT_FOUND;
    }
    other = findStudentById(db, newId);
    if (other >= 0 && other != index) {
        return STATUS_DUPLICATE;
    }

    /* 三份候选值先落到本地缓冲：newId/name/className 可能正指向本条记录。 */
    copyField(idBuf, (size_t)ID_CAP, newId);
    copyField(nameBuf, (size_t)NAME_CAP, name);
    copyField(classBuf, (size_t)CLASS_CAP, className);

    copyField(db->students[index].id, ID_CAP, idBuf);
    copyField(db->students[index].name, NAME_CAP, nameBuf);
    db->students[index].gender = gender;
    copyField(db->students[index].className, CLASS_CAP, classBuf);
    /* scores 完全不动：改学号必须保留成绩。 */
    return STATUS_OK;
}

/* ------------------------------------------------------------------ */
/* 删除                                                                */
/* ------------------------------------------------------------------ */

Status deleteStudent(Database *db, const char *id)
{
    int index;

    if (db == NULL || id == NULL) {
        return STATUS_INVALID;
    }
    if (!isCountSane(db->count, MAX_STUDENTS)) {
        return STATUS_INVALID;
    }
    index = findStudentById(db, id);
    if (index < 0) {
        return STATUS_NOT_FOUND;
    }
    if (index + 1 < db->count) {
        memmove(&db->students[index], &db->students[index + 1],
                (size_t)(db->count - index - 1) * sizeof(Student));
    }
    db->count--;
    resetStudent(&db->students[db->count]);
    return STATUS_OK;
}

/* ------------------------------------------------------------------ */
/* 组合查询                                                            */
/* ------------------------------------------------------------------ */

int filterStudents(const Database *db, const StudentFilter *filter,
    int order[MAX_STUDENTS])
{
    int courseIndex = -1;
    int out = 0;

    if (db == NULL || order == NULL) {
        return -1;
    }
    if (!isCountSane(db->count, MAX_STUDENTS) ||
        !isCountSane(db->courseCount, MAX_COURSES)) {
        return -1;
    }

    if (filter != NULL) {
        if (filter->gender < -1 || filter->gender > (int)GENDER_OTHER) {
            return -1;
        }
        if (filter->courseId != NULL) {
            /* 语法非法属非法参数；语法合法但库中没有该课程则无匹配（0）。 */
            if (!isValidCourseId(filter->courseId)) {
                return -1;
            }
            courseIndex = findCourseById(db, filter->courseId);
            if (courseIndex < 0) {
                return 0;
            }
        }
    }

    for (int i = 0; i < db->count; i++) {
        const Student *s = &db->students[i];

        if (filter != NULL) {
            if (filter->id != NULL && strcmp(s->id, filter->id) != 0) {
                continue;
            }
            if (filter->nameKeyword != NULL && filter->nameKeyword[0] != '\0' &&
                strstr(s->name, filter->nameKeyword) == NULL) {
                continue;
            }
            if (filter->className != NULL &&
                strcmp(s->className, filter->className) != 0) {
                continue;
            }
            if (filter->gender >= 0 && (int)s->gender != filter->gender) {
                continue;
            }
            if (courseIndex >= 0 &&
                s->scores[courseIndex] == SCORE_NOT_ENROLLED) {
                continue;
            }
        }
        order[out++] = i;
    }
    return out;
}
