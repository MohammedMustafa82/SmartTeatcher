import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from "docx";
import { saveAs } from "file-saver";
import { Question, LessonAnalysis } from "../types";

// Helper to detect if text is primarily Arabic (RTL)
const isRTL = (text: string) => /[\u0600-\u06FF]/.test(text);

export async function exportToWord(
  analysis: LessonAnalysis,
  questions: Question[],
  includeAnswers: boolean = true
) {
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        children: [
          new Paragraph({
            text: analysis.title,
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            bidirectional: isRTL(analysis.title),
            spacing: { after: 400 },
          }),
          new Paragraph({
            text: isRTL(analysis.summary) ? "ملخص الدرس" : "Lesson Summary",
            heading: HeadingLevel.HEADING_2,
            alignment: isRTL(analysis.summary) ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRTL(analysis.summary),
            spacing: { before: 400, after: 200 },
          }),
          new Paragraph({
            text: analysis.summary,
            alignment: isRTL(analysis.summary) ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRTL(analysis.summary),
            spacing: { after: 400 },
          }),
          new Paragraph({
            text: isRTL(questions[0]?.question || "") ? "الأسئلة" : "Questions",
            heading: HeadingLevel.HEADING_2,
            alignment: isRTL(questions[0]?.question || "") ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRTL(questions[0]?.question || ""),
            spacing: { before: 400, after: 200 },
          }),
          ...questions.flatMap((q, i) => {
            const qRTL = isRTL(q.question);
            return [
              new Paragraph({
                children: [
                  new TextRun({ 
                    text: `${i + 1}. ${q.question}`, 
                    bold: true,
                    rightToLeft: qRTL 
                  }),
                ],
                alignment: qRTL ? AlignmentType.RIGHT : AlignmentType.LEFT,
                bidirectional: qRTL,
                spacing: { before: 200, after: 100 },
              }),
              ...(q.options ? q.options.map((opt, optIdx) => 
                new Paragraph({
                  children: [
                    new TextRun({ 
                      text: `${String.fromCharCode(65 + optIdx)}) ${opt}`,
                      rightToLeft: qRTL
                    })
                  ],
                  alignment: qRTL ? AlignmentType.RIGHT : AlignmentType.LEFT,
                  bidirectional: qRTL,
                  indent: qRTL ? { right: 720 } : { left: 720 },
                  spacing: { after: 50 },
                })
              ) : []),
              new Paragraph({ text: "", spacing: { after: 100 } }),
            ];
          }),
          ...(includeAnswers ? [
            new Paragraph({
              text: isRTL(questions[0]?.answer || "") ? "نموذج الإجابة" : "Answer Key",
              heading: HeadingLevel.HEADING_2,
              alignment: isRTL(questions[0]?.answer || "") ? AlignmentType.RIGHT : AlignmentType.LEFT,
              bidirectional: isRTL(questions[0]?.answer || ""),
              spacing: { before: 800, after: 200 },
              pageBreakBefore: true,
            }),
            ...questions.map((q, i) => {
              const aRTL = isRTL(q.answer);
              return new Paragraph({
                children: [
                  new TextRun({ text: `${i + 1}. `, bold: true, rightToLeft: aRTL }),
                  new TextRun({ text: q.answer, rightToLeft: aRTL }),
                ],
                alignment: aRTL ? AlignmentType.RIGHT : AlignmentType.LEFT,
                bidirectional: aRTL,
                spacing: { after: 100 },
              });
            })
          ] : []),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${analysis.title}.docx`);
}
