#include "common.h"

#include <string.h>

static size_t fieldLength(const char *s, size_t cap)
{
    size_t n = 0;

    if (s == NULL)
        return cap;
    while (n < cap && s[n] != '\0')
        n++;
    return n;
}

static int validId(const char *s, size_t cap)
{
    size_t n = fieldLength(s, cap);

    if (n == 0 || n == cap)
        return 0;
    for (size_t i = 0; i < n; i++)
    {
        unsigned char c = (unsigned char)s[i];

        if (!((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')
            || (c >= 'a' && c <= 'z') || c == '_' || c == '-'))
            return 0;
    }
    return 1;
}

static int validText(const char *s, size_t cap, int allowEmpty)
{
    size_t n = fieldLength(s, cap);

    if (n == cap)
        return 0;
    if (n == 0)
        return allowEmpty;
    if (s[0] == ' ' || s[n - 1] == ' ')
        return 0;

    for (size_t i = 0; i < n;)
    {
        unsigned long cp = (unsigned char)s[i++];
        unsigned long min = 0;
        size_t extra = 0;

        if (cp >= 0xC2 && cp <= 0xDF)
        {
            cp &= 0x1F;
            extra = 1;
            min = 0x80;
        }
        else if (cp >= 0xE0 && cp <= 0xEF)
        {
            cp &= 0x0F;
            extra = 2;
            min = 0x800;
        }
        else if (cp >= 0xF0 && cp <= 0xF4)
        {
            cp &= 0x07;
            extra = 3;
            min = 0x10000;
        }
        else if (cp >= 0x80)
            return 0;

        if (extra > n - i)
            return 0;
        for (size_t j = 0; j < extra; j++)
        {
            unsigned char c = (unsigned char)s[i++];

            if ((c & 0xC0) != 0x80)
                return 0;
            cp = (cp << 6) | (c & 0x3F);
        }
        if (cp < min || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)
            || cp < 0x20 || (cp >= 0x7F && cp <= 0x9F))
            return 0;
    }
    return 1;
}

int isValidId(const char *id)
{
    return validId(id, ID_CAP);
}

int isValidCourseId(const char *id)
{
    return validId(id, COURSE_ID_CAP);
}

int isValidName(const char *name)
{
    return validText(name, NAME_CAP, 1);
}

int isValidClassName(const char *className)
{
    return validText(className, CLASS_CAP, 1);
}

int isValidCourseName(const char *name)
{
    return validText(name, COURSE_NAME_CAP, 0);
}

int isValidGender(Gender gender)
{
    return gender == GENDER_UNSET || gender == GENDER_MALE
        || gender == GENDER_FEMALE || gender == GENDER_OTHER;
}

int isValidScore(int score)
{
    return score >= 0 && score <= 100;
}

void initDatabase(Database *db)
{
    if (db == NULL)
        return;

    memset(db, 0, sizeof *db);
    for (int i = 0; i < MAX_STUDENTS; i++)
        for (int j = 0; j < MAX_COURSES; j++)
            db->students[i].scores[j] = SCORE_NOT_ENROLLED;
}

int findStudentById(const Database *db, const char *id)
{
    if (db == NULL || db->count < 0 || db->count > MAX_STUDENTS
        || !isValidId(id))
        return -1;

    for (int i = 0; i < db->count; i++)
        if (isValidId(db->students[i].id) && strcmp(db->students[i].id, id) == 0)
            return i;
    return -1;
}

int findCourseById(const Database *db, const char *id)
{
    if (db == NULL || db->courseCount < 0 || db->courseCount > MAX_COURSES
        || !isValidCourseId(id))
        return -1;

    for (int i = 0; i < db->courseCount; i++)
        if (isValidCourseId(db->courses[i].id) && strcmp(db->courses[i].id, id) == 0)
            return i;
    return -1;
}

int matchesClass(const Student *student, const char *className)
{
    if (student == NULL)
        return 0;
    if (className == NULL)
        return 1;

    return isValidClassName(className) && isValidClassName(student->className)
        && strcmp(student->className, className) == 0;
}

Status validateDatabase(const Database *db)
{
    if (db == NULL)
        return STATUS_INVALID;
    if (db->count < 0 || db->count > MAX_STUDENTS
        || db->courseCount < 0 || db->courseCount > MAX_COURSES)
        return STATUS_CORRUPT;

    for (int i = 0; i < db->courseCount; i++)
    {
        const Course *course = &db->courses[i];

        if (!isValidCourseId(course->id) || !isValidCourseName(course->name))
            return STATUS_CORRUPT;
        for (int j = 0; j < i; j++)
            if (strcmp(course->id, db->courses[j].id) == 0)
                return STATUS_CORRUPT;
    }

    for (int i = 0; i < db->count; i++)
    {
        const Student *student = &db->students[i];

        if (!isValidId(student->id) || !isValidName(student->name)
            || !isValidClassName(student->className) || !isValidGender(student->gender))
            return STATUS_CORRUPT;

        for (int j = 0; j < i; j++)
            if (strcmp(student->id, db->students[j].id) == 0)
                return STATUS_CORRUPT;
        for (int j = 0; j < MAX_COURSES; j++)
        {
            int score = student->scores[j];

            if (j >= db->courseCount)
            {
                if (score != SCORE_NOT_ENROLLED)
                    return STATUS_CORRUPT;
            }
            else if (score != SCORE_NOT_ENROLLED && score != SCORE_UNSET
                && !isValidScore(score))
                return STATUS_CORRUPT;
        }
    }

    return STATUS_OK;
}
