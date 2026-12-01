/** 一次生成给 3 个候选,用种子表示。rand 可注入,便于测试。 */
export function makeCandidateSeeds(rand: () => number = Math.random): number[] {
  return [0, 1, 2].map(() => (rand() * 1e6) | 0)
}

export const CANDIDATE_LABELS = ['A', 'B', 'C'] as const
