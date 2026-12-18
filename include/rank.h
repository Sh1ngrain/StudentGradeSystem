#ifndef SGMS_RANK_H
#define SGMS_RANK_H

#include "common.h"

typedef enum {
    SORT_ID, SORT_NAME, SORT_GENDER, SORT_CLASS,
    SORT_TOTAL, SORT_AVERAGE, SORT_COURSE_SCORE
} SortField;
typedef enum { SORT_ASC=0, SORT_DESC=1 } SortDirection;
typedef struct {
    SortField field;
    SortDirection direction;
    const char *courseId; /* 仅单科排序必填 */
} SortSpec;
typedef struct {
    int studentIndex;
    int rank;
    int numerator;
    int denominator;
} RankEntry;
Status sortStudents(const Database *db, int order[MAX_STUDENTS],
    int count, const SortSpec *spec);
int rankByAverage(const Database *db, const char *className,
    RankEntry entries[MAX_STUDENTS]);
int rankByCourse(const Database *db, const char *className,
    const char *courseId, RankEntry entries[MAX_STUDENTS]);

#endif
