/* 知序教务 V3.3 — C 模块：自定义排序与排名（负责成员：D）
 * 接口声明见 include/rank.h；功能与排名规则见 README.md。
 * 排序只重排调用方给出的合法下标数组，绝不修改数据库；排名为只读。
 */

#include "rank.h"
#include "score.h"   /* 架构允许 rank 依赖 score；排序/排名复用其汇总查询 */

#include <string.h>

/* 用 long 交叉相乘比较 numA/denA 与 numB/denB，避免浮点误差。
 * 数值上界 3000*30 = 90000，long 足够。 */
static int compareFraction(int numA, int denA, int numB, int denB)
{
    long lhs = (long)numA * (long)denB;
    long rhs = (long)numB * (long)denA;

    if (lhs < rhs) {
        return -1;
    }
    if (lhs > rhs) {
        return 1;
    }
    return 0;
}

/* 缺失值判定：这些记录在升序和降序中都应排在末尾。 */
static int isMissing(const Database *db, int index,
                     const SortSpec *spec, int courseIndex)
{
    const Student *student = &db->students[index];

    switch (spec->field) {
    case SORT_NAME:
        return student->name[0] == '\0';
    case SORT_CLASS:
        return student->className[0] == '\0';
    case SORT_GENDER:
        return student->gender == GENDER_UNSET;
    case SORT_TOTAL:
    case SORT_AVERAGE:
        return isScoreComplete(db, student) != 1;
    case SORT_COURSE_SCORE:
        return student->scores[courseIndex] < 0;
    case SORT_ID:
    default:
        return 0;
    }
}

/* 主键比较（仅在双方都有有效值时调用）；返回值 >0 表示 a 在 b 之后。 */
static int compareKey(const Database *db, int a, int b,
                      const SortSpec *spec, int courseIndex)
{
    const Student *sa = &db->students[a];
    const Student *sb = &db->students[b];
    int totalA;
    int totalB;
    int enrollA;
    int enrollB;
    int scoreA;
    int scoreB;

    switch (spec->field) {
    case SORT_ID:
        return strcmp(sa->id, sb->id);
    case SORT_NAME:
        return strcmp(sa->name, sb->name);
    case SORT_CLASS:
        return strcmp(sa->className, sb->className);
    case SORT_GENDER:
        if (sa->gender < sb->gender) {
            return -1;
        }
        return (sa->gender > sb->gender) ? 1 : 0;
    case SORT_TOTAL:
        totalA = getTotal(db, sa);
        totalB = getTotal(db, sb);
        if (totalA < totalB) {
            return -1;
        }
        return (totalA > totalB) ? 1 : 0;
    case SORT_AVERAGE:
        totalA = getTotal(db, sa);
        totalB = getTotal(db, sb);
        enrollA = getEnrolledCount(db, sa);
        enrollB = getEnrolledCount(db, sb);
        return compareFraction(totalA, enrollA, totalB, enrollB);
    case SORT_COURSE_SCORE:
        scoreA = sa->scores[courseIndex];
        scoreB = sb->scores[courseIndex];
        if (scoreA < scoreB) {
            return -1;
        }
        return (scoreA > scoreB) ? 1 : 0;
    default:
        return 0;
    }
}

static int compareStudents(const Database *db, int a, int b,
                           const SortSpec *spec, int courseIndex)
{
    int missingA = isMissing(db, a, spec, courseIndex);
    int missingB = isMissing(db, b, spec, courseIndex);
    int cmp;

    if (missingA != missingB) {
        return missingA ? 1 : -1; /* 缺失始终最后 */
    }
    if (missingA == 1) {
        /* 双方都缺失：按学号升序展示，与排序方向无关。 */
        return strcmp(db->students[a].id, db->students[b].id);
    }

    cmp = compareKey(db, a, b, spec, courseIndex);
    if (spec->direction == SORT_DESC) {
        cmp = -cmp;
    }
    if (cmp == 0) {
        /* 主键相同按学号升序，与方向无关。 */
        cmp = strcmp(db->students[a].id, db->students[b].id);
    }
    return cmp;
}

static void insertionSort(int order[], int count, const Database *db,
                          const SortSpec *spec, int courseIndex)
{
    int i;
    int j;

    for (i = 1; i < count; ++i) {
        int key = order[i];
        j = i - 1;
        while (j >= 0 &&
               compareStudents(db, order[j], key, spec, courseIndex) > 0) {
            order[j + 1] = order[j];
            --j;
        }
        order[j + 1] = key;
    }
}

Status sortStudents(const Database *db, int order[MAX_STUDENTS],
                    int count, const SortSpec *spec)
{
    int courseIndex = -1;
    int i;
    int j;

    if (db == NULL || order == NULL || spec == NULL) {
        return STATUS_INVALID;
    }
    if (count < 0 || count > MAX_STUDENTS) {
        return STATUS_INVALID;
    }
    /* 按接口约定：先校验索引与重复，再校验字段、方向与单科编号。 */
    for (i = 0; i < count; ++i) {
        if (order[i] < 0 || order[i] >= db->count) {
            return STATUS_INVALID;
        }
        for (j = 0; j < i; ++j) {
            if (order[j] == order[i]) {
                return STATUS_INVALID;
            }
        }
    }
    if (spec->field < SORT_ID || spec->field > SORT_COURSE_SCORE) {
        return STATUS_INVALID;
    }
    if (spec->direction != SORT_ASC && spec->direction != SORT_DESC) {
        return STATUS_INVALID;
    }
    if (spec->field == SORT_COURSE_SCORE) {
        if (spec->courseId == NULL ||
            isValidCourseId(spec->courseId) != 1) {
            return STATUS_INVALID;
        }
        courseIndex = findCourseById(db, spec->courseId);
        if (courseIndex < 0) {
            return STATUS_NOT_FOUND;
        }
    }

    /* 全部校验通过后才重排；原数据库不受影响。 */
    insertionSort(order, count, db, spec, courseIndex);
    return STATUS_OK;
}

/* 将收集到的 (下标, 分子, 分母) 按平均分降序排列并赋予并列名次。
 * 同分按学号升序展示（不影响名次）；1,2,2,4 为 standard competition ranking。 */
static void buildRankEntries(const Database *db, int *indexes,
                             int *numerators, int *denominators,
                             int count, RankEntry entries[])
{
    int i;
    int j;
    int currentRank = 0;

    for (i = 1; i < count; ++i) {
        int keyIndex = indexes[i];
        int keyNum = numerators[i];
        int keyDen = denominators[i];
        j = i - 1;
        while (j >= 0) {
            int cmp = compareFraction(keyNum, keyDen,
                                      numerators[j], denominators[j]);
            if (cmp > 0 || (cmp == 0 &&
                strcmp(db->students[keyIndex].id,
                       db->students[indexes[j]].id) < 0)) {
                indexes[j + 1] = indexes[j];
                numerators[j + 1] = numerators[j];
                denominators[j + 1] = denominators[j];
                --j;
            } else {
                break;
            }
        }
        indexes[j + 1] = keyIndex;
        numerators[j + 1] = keyNum;
        denominators[j + 1] = keyDen;
    }

    for (i = 0; i < count; ++i) {
        if (i == 0 || compareFraction(numerators[i], denominators[i],
                                      numerators[i - 1],
                                      denominators[i - 1]) != 0) {
            currentRank = i + 1;
        }
        entries[i].studentIndex = indexes[i];
        entries[i].rank = currentRank;
        entries[i].numerator = numerators[i];
        entries[i].denominator = denominators[i];
    }
}

int rankByAverage(const Database *db, const char *className,
                  RankEntry entries[MAX_STUDENTS])
{
    int indexes[MAX_STUDENTS];
    int numerators[MAX_STUDENTS];
    int denominators[MAX_STUDENTS];
    int count = 0;
    int i;

    if (db == NULL || entries == NULL) {
        return -1;
    }
    if (className != NULL && isValidClassName(className) != 1) {
        return -1;
    }

    for (i = 0; i < db->count; ++i) {
        const Student *student = &db->students[i];
        if (matchesClass(student, className) != 1) {
            continue;
        }
        if (isScoreComplete(db, student) != 1) {
            continue; /* 未录入、零门者不参排 */
        }
        indexes[count] = i;
        numerators[count] = getTotal(db, student);
        denominators[count] = getEnrolledCount(db, student);
        ++count;
    }

    buildRankEntries(db, indexes, numerators, denominators, count, entries);
    return count;
}

int rankByCourse(const Database *db, const char *className,
                 const char *courseId, RankEntry entries[MAX_STUDENTS])
{
    int indexes[MAX_STUDENTS];
    int numerators[MAX_STUDENTS];
    int denominators[MAX_STUDENTS];
    int count = 0;
    int courseIndex;
    int i;

    if (db == NULL || courseId == NULL || entries == NULL) {
        return -1;
    }
    if (className != NULL && isValidClassName(className) != 1) {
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
        const Student *student = &db->students[i];
        int score;
        if (matchesClass(student, className) != 1) {
            continue;
        }
        score = student->scores[courseIndex];
        if (score < 0) {
            continue; /* 未选或未录入不参排 */
        }
        indexes[count] = i;
        numerators[count] = score;
        denominators[count] = 1;
        ++count;
    }

    buildRankEntries(db, indexes, numerators, denominators, count, entries);
    return count;
}
