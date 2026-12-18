#ifndef SGMS_COMMON_H
#define SGMS_COMMON_H

#include <stddef.h>
#define MAX_STUDENTS 500
#define MAX_COURSES 30
#define ID_CAP 20
#define NAME_CAP 64
#define CLASS_CAP 64
#define COURSE_ID_CAP 20
#define COURSE_NAME_CAP 64
#define SCORE_NOT_ENROLLED (-2)
#define SCORE_UNSET (-1)

typedef enum { GENDER_UNSET=0, GENDER_MALE=1, GENDER_FEMALE=2,
               GENDER_OTHER=3 } Gender;
typedef struct {
    char id[COURSE_ID_CAP];
    char name[COURSE_NAME_CAP];
} Course;
typedef struct {
    char id[ID_CAP];
    char name[NAME_CAP];
    Gender gender;
    char className[CLASS_CAP];
    int scores[MAX_COURSES];
} Student;
typedef struct {
    Student students[MAX_STUDENTS];
    Course courses[MAX_COURSES];
    int count;
    int courseCount;
} Database;
typedef enum {
    STATUS_OK=1, STATUS_INVALID=0, STATUS_NOT_FOUND=-1,
    STATUS_DUPLICATE=-2, STATUS_FULL=-3, STATUS_IO=-4,
    STATUS_CORRUPT=-5, STATUS_VERSION=-6, STATUS_NO_DATA=-7,
    STATUS_FILE_MISSING=-8, STATUS_NOT_ENROLLED=-9,
    STATUS_ALREADY_ENROLLED=-10, STATUS_RECOVERY_REQUIRED=-11
} Status;
void initDatabase(Database *db);
int findStudentById(const Database *db, const char *id);
int findCourseById(const Database *db, const char *id);
int isValidId(const char *id);
int isValidCourseId(const char *id);
int isValidName(const char *name);
int isValidClassName(const char *className);
int isValidCourseName(const char *name);
int isValidGender(Gender gender);
int isValidScore(int score);
int matchesClass(const Student *student, const char *className);
Status validateDatabase(const Database *db);

#endif
