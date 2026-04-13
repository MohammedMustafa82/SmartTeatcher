export type Difficulty = 'easy' | 'medium' | 'hard';
export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
export type QuestionType = 'mcq' | 'true_false' | 'math';

export interface Question {
  id: string;
  type: QuestionType;
  question: string;
  options?: string[];
  answer: string;
  explanation?: string;
  diagramDescription?: string;
}

export interface GenerationConfig {
  count: number;
  difficulty: Difficulty;
  bloomLevels: BloomLevel[];
  types: QuestionType[];
}

export interface LessonAnalysis {
  title: string;
  summary: string;
  keyConcepts: string[];
  parts: {
    id: string;
    title: string;
    description: string;
  }[];
}

export interface TableOfSpecifications {
  rows: {
    topic: string;
    bloomLevels: Record<BloomLevel, number>;
    total: number;
    weight: number;
  }[];
  totalQuestions: number;
}
