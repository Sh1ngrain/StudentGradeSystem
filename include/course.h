#ifndef SGMS_COURSE_H
#define SGMS_COURSE_H

#include "common.h"

Status addCourse(Database *db, const Course *course);
Status updateCourse(Database *db, const char *oldId,
    const char *newId, const char *name);
Status deleteCourse(Database *db, const char *courseId);
int countEnrolled(const Database *db, const char *courseId);
Status enrollCourse(Database *db, const char *studentId, const char *courseId);
Status dropCourse(Database *db, const char *studentId, const char *courseId);
Status replaceCourse(Database *db, const char *studentId,
    const char *oldCourseId, const char *newCourseId);

#endif
