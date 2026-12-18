/* 知序教务 V3.3 — C 模块：课程维护与选课关系（负责成员：C）
 * 接口声明见 include/course.h；功能与业务规则见 README.md。
 * 所有操作在校验通过后才修改数据库；失败不破坏有效数据。
 */

#include "course.h"

#include <string.h>

Status addCourse(Database *db, const Course *course)
{
    char idCopy[COURSE_ID_CAP];
    char nameCopy[COURSE_NAME_CAP];
    int i;

    if (db == NULL || course == NULL) {
        return STATUS_INVALID;
    }
    if (isValidCourseId(course->id) != 1 ||
        isValidCourseName(course->name) != 1) {
        return STATUS_INVALID;
    }
    if (findCourseById(db, course->id) >= 0) {
        return STATUS_DUPLICATE;
    }
    if (db->courseCount >= MAX_COURSES) {
        return STATUS_FULL;
    }

    /* 先复制到局部缓冲：course 可能指向 db 内部或即将写入的槽位。 */
    strcpy(idCopy, course->id);
    strcpy(nameCopy, course->name);

    strcpy(db->courses[db->courseCount].id, idCopy);
    strcpy(db->courses[db->courseCount].name, nameCopy);
    /* 含未使用学生槽在内，所有新槽位均为「未选」。 */
    for (i = 0; i < MAX_STUDENTS; ++i) {
        db->students[i].scores[db->courseCount] = SCORE_NOT_ENROLLED;
    }
    ++db->courseCount;
    return STATUS_OK;
}

Status updateCourse(Database *db, const char *oldId,
                    const char *newId, const char *name)
{
    int oldIndex;
    int newIndex;
    char idCopy[COURSE_ID_CAP];
    char nameCopy[COURSE_NAME_CAP];

    if (db == NULL || oldId == NULL || newId == NULL || name == NULL) {
        return STATUS_INVALID;
    }
    if (isValidCourseId(oldId) != 1 || isValidCourseId(newId) != 1 ||
        isValidCourseName(name) != 1) {
        return STATUS_INVALID;
    }
    oldIndex = findCourseById(db, oldId);
    if (oldIndex < 0) {
        return STATUS_NOT_FOUND;
    }
    newIndex = findCourseById(db, newId);
    if (newIndex >= 0 && newIndex != oldIndex) {
        return STATUS_DUPLICATE;
    }

    /* 别名安全：参数可能指向 db->courses 内的字段，先全部复制再提交。 */
    strcpy(idCopy, newId);
    strcpy(nameCopy, name);
    strcpy(db->courses[oldIndex].id, idCopy);
    strcpy(db->courses[oldIndex].name, nameCopy);
    /* 课程下标不变，对应成绩原样保留。 */
    return STATUS_OK;
}

Status deleteCourse(Database *db, const char *courseId)
{
    int index;
    int i;
    int j;

    if (db == NULL || courseId == NULL) {
        return STATUS_INVALID;
    }
    if (isValidCourseId(courseId) != 1) {
        return STATUS_INVALID;
    }
    index = findCourseById(db, courseId);
    if (index < 0) {
        return STATUS_NOT_FOUND;
    }

    /* 课程数组同向前移。 */
    for (i = index; i < db->courseCount - 1; ++i) {
        db->courses[i] = db->courses[i + 1];
    }
    db->courses[db->courseCount - 1].id[0] = '\0';
    db->courses[db->courseCount - 1].name[0] = '\0';

    /* 每名学生的成绩槽同步同向前移，末尾清为「未选」。 */
    for (i = 0; i < MAX_STUDENTS; ++i) {
        for (j = index; j < db->courseCount - 1; ++j) {
            db->students[i].scores[j] = db->students[i].scores[j + 1];
        }
        db->students[i].scores[db->courseCount - 1] = SCORE_NOT_ENROLLED;
    }
    --db->courseCount;
    return STATUS_OK;
}

int countEnrolled(const Database *db, const char *courseId)
{
    int courseIndex;
    int count = 0;
    int i;

    if (db == NULL || courseId == NULL) {
        return -1;
    }
    if (isValidCourseId(courseId) != 1) {
        return -1;
    }
    courseIndex = findCourseById(db, courseId);
    if (courseIndex < 0) {
        return -1;
    }
    for (i = 0; i < db->count; ++i) {
        if (db->students[i].scores[courseIndex] != SCORE_NOT_ENROLLED) {
            ++count;
        }
    }
    return count;
}

Status enrollCourse(Database *db, const char *studentId, const char *courseId)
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
    if (db->students[studentIndex].scores[courseIndex] != SCORE_NOT_ENROLLED) {
        return STATUS_ALREADY_ENROLLED;
    }
    db->students[studentIndex].scores[courseIndex] = SCORE_UNSET;
    return STATUS_OK;
}

Status dropCourse(Database *db, const char *studentId, const char *courseId)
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
    db->students[studentIndex].scores[courseIndex] = SCORE_NOT_ENROLLED;
    return STATUS_OK;
}

Status replaceCourse(Database *db, const char *studentId,
                     const char *oldCourseId, const char *newCourseId)
{
    int studentIndex;
    int oldIndex;
    int newIndex;

    if (db == NULL || studentId == NULL || oldCourseId == NULL ||
        newCourseId == NULL) {
        return STATUS_INVALID;
    }
    if (isValidId(studentId) != 1 || isValidCourseId(oldCourseId) != 1 ||
        isValidCourseId(newCourseId) != 1) {
        return STATUS_INVALID;
    }
    if (strcmp(oldCourseId, newCourseId) == 0) {
        return STATUS_INVALID; /* 换课目标必须与源课程不同。 */
    }
    studentIndex = findStudentById(db, studentId);
    oldIndex = findCourseById(db, oldCourseId);
    newIndex = findCourseById(db, newCourseId);
    if (studentIndex < 0 || oldIndex < 0 || newIndex < 0) {
        return STATUS_NOT_FOUND;
    }
    if (db->students[studentIndex].scores[oldIndex] == SCORE_NOT_ENROLLED) {
        return STATUS_NOT_ENROLLED;
    }
    if (db->students[studentIndex].scores[newIndex] != SCORE_NOT_ENROLLED) {
        return STATUS_ALREADY_ENROLLED;
    }

    /* 全部校验通过后再原子提交；旧课成绩不转移到新课。 */
    db->students[studentIndex].scores[oldIndex] = SCORE_NOT_ENROLLED;
    db->students[studentIndex].scores[newIndex] = SCORE_UNSET;
    return STATUS_OK;
}
