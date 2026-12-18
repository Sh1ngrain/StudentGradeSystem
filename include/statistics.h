#ifndef SGMS_STATISTICS_H
#define SGMS_STATISTICS_H

#include "common.h"

typedef struct {
    int scopeCount, enrolledCount, count, missingCount, notEnrolledCount;
    int max, min, passCount, excellentCount;
    double average, passRate, excellentRate;
    int distribution[5];
} Statistics;
Status calculateStatistics(const Database *db, const char *className,
    const char *courseId, Statistics *result);
Status calculateOverallAverage(const Database *db, const char *className,
    int *completeCount, double *average);
int listWarnings(const Database *db, const char *className,
    int order[MAX_STUDENTS]);
int listMissingScores(const Database *db, const char *className,
    int order[MAX_STUDENTS]);

#endif
