#ifndef SGMS_STUDENT_H
#define SGMS_STUDENT_H

#include "common.h"

typedef struct {
    const char *id;          /* NULL 不筛选；精确匹配 */
    const char *nameKeyword; /* NULL/空 不筛选；子串 */
    const char *className;   /* NULL 全部；空 匹配未填写 */
    int gender;              /* -1 全部；0..3 精确 */
    const char *courseId;    /* NULL 全部；已选指定课程 */
} StudentFilter;
Status addStudent(Database *db, const Student *student);
Status updateStudent(Database *db, const char *oldId,
    const char *newId, const char *name, Gender gender, const char *className);
Status deleteStudent(Database *db, const char *id);
int filterStudents(const Database *db, const StudentFilter *filter,
    int order[MAX_STUDENTS]);

#endif
