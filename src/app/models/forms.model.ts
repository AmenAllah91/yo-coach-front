export enum QuestionType {
  MULTIPLE_CHOICE = 'MULTIPLE_CHOICE',
  STAR_RATING = 'STAR_RATING',
  YES_NO = 'YES_NO',
  TEXT = 'TEXT',
  DATE = 'DATE',
  /** The client's progress pictures (front, side, back), 2026-12-03. */
  PHOTO = 'PHOTO',
}

/** A picture of a PHOTO answer: one of the client's progress pictures (imageUrl: its object path). */
export interface AnswerPhoto {
  pictureId: string;
  imageUrl?: string | null;
  pose?: string | null;
}

export type Answer =
  | { questionId: string; type: QuestionType.MULTIPLE_CHOICE; selectedOptionId: string | null; selectedOptionIds?: string[] | null }
  | { questionId: string; type: QuestionType.STAR_RATING; rating: number | null }
  | { questionId: string; type: QuestionType.YES_NO; yes: boolean | null }
  | { questionId: string; type: QuestionType.TEXT; text: string | null }
  | { questionId: string; type: QuestionType.DATE; date: string | null }
  | { questionId: string; type: QuestionType.PHOTO; photos?: AnswerPhoto[] | null; text?: string | null };

export interface SubmissionPayload {
  answers: Answer[];
}

export interface Submission {
  id: string;
  assignmentId: string;
  formId: string;
  respondentId: string;
  ownerId: string;
  answers: Answer[];
  submittedAt?: string;
}
