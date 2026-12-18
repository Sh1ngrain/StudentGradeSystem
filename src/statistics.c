/*
 * src/statistics.c  —— D 组员实现：单科统计、综合均分、预警与未录入提醒
 *
 * 接口声明见 include/statistics.h；功能与统计口径见 README.md。
 * 依赖：common.h（A 的校验/查找/班级匹配）、score.h（C 的成绩口径函数）。
 *
 * 统计口径（与 README.md「成绩计算规则」一致）：
 *   scopeCount       班级范围内的学生总数
 *   enrolledCount    范围内已选该课的人数（= count + missingCount）
 *   count            有效成绩人数（0..100，含 0 分），即各类比率的分母
 *   missingCount     已选未录入（-1）
 *   notEnrolledCount 未选（-2）
 *   区间             0-59 / 60-69 / 70-79 / 80-89 / 90-100
 *   及格 >= 60，优秀 >= 90；比率是 0..100 的百分数，分母 count
 *   count == 0 时 max/min/average/passRate/excellentRate 一律 -1（表示暂无），
 *   计数与分布照实为 0，绝不产生除法或伪造的 0%。
 */
#include "statistics.h"

#include <string.h>

#include "common.h"
#include "score.h"

#define STAT_PASS_LINE 60
#define STAT_EXCELLENT_LINE 90
#define STAT_DISTRIBUTION_BUCKETS 5

/* 把结果恢复为空结果：计数清零，派生指标置 -1（暂无） */
static void resetStatistics(Statistics *result)
{
    memset(result, 0, sizeof *result);
    result->max = -1;
    result->min = -1;
    result->average = -1.0;
    result->passRate = -1.0;
    result->excellentRate = -1.0;
}

/* 分数到五段分布的段号；只在 0..100 的合法成绩上调用 */
static int distributionIndex(int score)
{
    if (score < STAT_PASS_LINE) return 0;
    if (score < 70) return 1;
    if (score < 80) return 2;
    if (score < STAT_EXCELLENT_LINE) return 3;
    return 4;
}

/* 数据库结构自身是否处于可遍历状态（不替代 validateDatabase 的字段级校验） */
static int hasSaneShape(const Database *db)
{
    return db->count >= 0 && db->count <= MAX_STUDENTS &&
           db->courseCount >= 0 && db->courseCount <= MAX_COURSES;
}

Status calculateStatistics(const Database *db, const char *className,
    const char *courseId, Statistics *result)
{
    int courseIndex;
    int i;
    long sum = 0;
    int maxScore = -1;
    int minScore = -1;

    if (db == NULL || result == NULL || courseId == NULL) {
        return STATUS_INVALID;
    }
    if (!hasSaneShape(db)) {
        return STATUS_CORRUPT;
    }
    if (!isValidCourseId(courseId)) {
        return STATUS_INVALID;
    }
    if (className != NULL && !isValidClassName(className)) {
        return STATUS_INVALID;
    }
    courseIndex = findCourseById(db, courseId);
    if (courseIndex < 0) {
        return STATUS_NOT_FOUND;
    }

    resetStatistics(result);

    for (i = 0; i < db->count; i++) {
        const Student *student = &db->students[i];
        int score;

        if (!matchesClass(student, className)) {
            continue;
        }
        result->scopeCount++;

        score = student->scores[courseIndex];
        if (score == SCORE_NOT_ENROLLED) {
            result->notEnrolledCount++;
            continue;
        }
        /* 到此处 score 必须落在 -1 或 0..100；其余视为损坏数据，失败且不返回半成品 */
        if (score < SCORE_UNSET || score > 100) {
            resetStatistics(result);
            return STATUS_CORRUPT;
        }
        result->enrolledCount++;
        if (score == SCORE_UNSET) {
            result->missingCount++;
            continue;
        }

        result->count++;
        sum += (long)score;
        if (maxScore < 0 || score > maxScore) maxScore = score;
        if (minScore < 0 || score < minScore) minScore = score;
        if (score >= STAT_PASS_LINE) result->passCount++;
        if (score >= STAT_EXCELLENT_LINE) result->excellentCount++;
        result->distribution[distributionIndex(score)]++;
    }

    if (result->count == 0) {
        /* 无有效成绩：保持“暂无”语义，计数与分布已是真实值 */
        return STATUS_OK;
    }

    result->max = maxScore;
    result->min = minScore;
    result->average = (double)sum / (double)result->count;
    result->passRate =
        100.0 * (double)result->passCount / (double)result->count;
    result->excellentRate =
        100.0 * (double)result->excellentCount / (double)result->count;
    return STATUS_OK;
}

Status calculateOverallAverage(const Database *db, const char *className,
    int *completeCount, double *average)
{
    int i;
    double sum = 0.0;
    int complete = 0;

    if (db == NULL || completeCount == NULL || average == NULL) {
        return STATUS_INVALID;
    }
    if (!hasSaneShape(db)) {
        return STATUS_CORRUPT;
    }
    if (className != NULL && !isValidClassName(className)) {
        return STATUS_INVALID;
    }

    for (i = 0; i < db->count; i++) {
        const Student *student = &db->students[i];
        double personalAverage;

        if (!matchesClass(student, className)) {
            continue;
        }
        if (!isScoreComplete(db, student)) {
            continue;
        }
        personalAverage = getAverage(db, student);
        if (personalAverage < 0.0) {
            /* 完整但取不到均分属于异常，不计入，避免污染等权平均 */
            continue;
        }
        sum += personalAverage;
        complete++;
    }

    *completeCount = complete;
    *average = (complete > 0) ? (sum / (double)complete) : -1.0;
    return STATUS_OK;
}

/* 预警/缺失的公共扫描：每人只出现一次，保持数据库原序 */
static int collectStudents(const Database *db, const char *className,
    int order[MAX_STUDENTS], int wantMissing)
{
    int i;
    int found = 0;

    if (db == NULL || order == NULL) {
        return -1;
    }
    if (!hasSaneShape(db)) {
        return -1;
    }
    if (className != NULL && !isValidClassName(className)) {
        return -1;
    }

    for (i = 0; i < db->count; i++) {
        const Student *student = &db->students[i];
        int c;
        int hit = 0;

        if (!matchesClass(student, className)) {
            continue;
        }
        for (c = 0; c < db->courseCount; c++) {
            int score = student->scores[c];
            if (wantMissing) {
                if (score == SCORE_UNSET) {
                    hit = 1;
                    break;
                }
            } else if (score >= 0 && score < STAT_PASS_LINE) {
                hit = 1;
                break;
            }
        }
        if (hit) {
            order[found++] = i;
        }
    }
    return found;
}

int listWarnings(const Database *db, const char *className,
    int order[MAX_STUDENTS])
{
    return collectStudents(db, className, order, 0);
}

int listMissingScores(const Database *db, const char *className,
    int order[MAX_STUDENTS])
{
    return collectStudents(db, className, order, 1);
}
