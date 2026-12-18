#ifndef SGMS_SCORE_H
#define SGMS_SCORE_H

#include "common.h"

Status setScore(Database *db, const char *studentId,
    const char *courseId, int score);
Status clearScore(Database *db, const char *studentId, const char *courseId);
int getEnrolledCount(const Database *db, const Student *student);
int getRecordedCount(const Database *db, const Student *student);
int isScoreComplete(const Database *db, const Student *student);
int getTotal(const Database *db, const Student *student);
double getAverage(const Database *db, const Student *student);

#endif
