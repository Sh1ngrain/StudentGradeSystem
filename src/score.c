/* 知序教务 V3.3 — C 模块：成绩维护与汇总（负责成员：C）
 * 接口声明见 include/score.h；功能与成绩计算规则见 README.md。
 * 仅遍历 db->courseCount 个有效课程槽；不完整时不给出总分/均分。
 */

#include "score.h"

/* student 必须是库中当前有效记录，或与其课程映射一致的只读副本。 */
static int studentIsValid(const Database *db, const Student *student)
{
    if (db == NULL || student == NULL) {
        return 0;
    }
    if (isValidId(student->id) != 1) {
        return 0;
    }
    if (findStudentById(db, student->id) < 0) {
        return 0;
    }
    return 1;
}

Status setScore(Database *db, const char *studentId,
                const char *courseId, int score)
{
    int studentIndex;
    int courseIndex;

    if (db == NULL || studentId == NULL || courseId == NULL) {
        return STATUS_INVALID;
    }
    if (isValidId(studentId) != 1 || isValidCourseId(courseId) != 1 ||
        isValidScore(score) != 1) {
        return STATUS_INVALID;
    }
    studentIndex = findStudentById(db, studentId);
    courseIndex = findCourseById(db, courseId);
    if (studentIndex < 0 || courseIndex < 0) {
        return STATUS_NOT_FOUND;
    }
    if (db->students[studentIndex].scores[courseIndex] == SCORE_NOT_ENROLLED) {
        return STATUS_NOT_ENROLLED;
    }
    db->students[studentIndex].scores[courseIndex] = score;
    return STATUS_OK;
}

Status clearScore(Database *db, const char *studentId, const char *courseId)
{
    int studentIndex;
    int courseIndex;

    if (db == NULL || studentId == NULL || courseId == NULL) {
        return STATUS_INVALID;
    }
    if (isValidId(studentId) != 1 || isValidCourseId(courseId) != 1) {
        return STATUS_INVALID;
    }
    studentIndex = findStudentById(db, studentId);
    courseIndex = findCourseById(db, courseId);
    if (studentIndex < 0 || courseIndex < 0) {
        return STATUS_NOT_FOUND;
    }
    if (db->students[studentIndex].scores[courseIndex] == SCORE_NOT_ENROLLED) {
        return STATUS_NOT_ENROLLED;
    }
    /* 已是 -1 时写入 -1，幂等成功。 */
    db->students[studentIndex].scores[courseIndex] = SCORE_UNSET;
    return STATUS_OK;
}

int getEnrolledCount(const Database *db, const Student *student)
{
    int count = 0;
    int i;

    if (studentIsValid(db, student) != 1) {
        return -1;
    }
    for (i = 0; i < db->courseCount; ++i) {
        if (student->scores[i] != SCORE_NOT_ENROLLED) {
            ++count;
        }
    }
    return count;
}

int getRecordedCount(const Database *db, const Student *student)
{
    int count = 0;
    int i;

    if (studentIsValid(db, student) != 1) {
        return -1;
    }
    for (i = 0; i < db->courseCount; ++i) {
        if (student->scores[i] >= 0) {
            ++count;
        }
    }
    return count;
}

int isScoreComplete(const Database *db, const Student *student)
{
    int enrolled;
    int recorded;

    if (studentIsValid(db, student) != 1) {
        return -1;
    }
    enrolled = getEnrolledCount(db, student);
    recorded = getRecordedCount(db, student);
    if (enrolled < 0 || recorded < 0) {
        return -1;
    }
    /* 至少选一科，且所选科目全部已录入。 */
    return (enrolled > 0 && enrolled == recorded) ? 1 : 0;
}

int getTotal(const Database *db, const Student *student)
{
    int total = 0;
    int i;

    if (isScoreComplete(db, student) != 1) {
        return -1;
    }
    for (i = 0; i < db->courseCount; ++i) {
        if (student->scores[i] >= 0) {
            total += student->scores[i];
        }
    }
    return total;
}

double getAverage(const Database *db, const Student *student)
{
    int total;
    int enrolled;

    if (isScoreComplete(db, student) != 1) {
        return -1.0;
    }
    total = getTotal(db, student);
    enrolled = getEnrolledCount(db, student);
    if (total < 0 || enrolled <= 0) {
        return -1.0;
    }
    return (double)total / (double)enrolled;
}
