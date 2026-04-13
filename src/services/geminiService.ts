import { GoogleGenAI, Type } from "@google/genai";
import { Question, GenerationConfig, LessonAnalysis, Difficulty, BloomLevel } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

const difficultyMap: Record<Difficulty, string> = {
  easy: "سهل",
  medium: "متوسط",
  hard: "صعب"
};

const bloomMap: Record<BloomLevel, string> = {
  remember: "التذكر",
  understand: "الفهم",
  apply: "التطبيق",
  analyze: "التحليل",
  evaluate: "التقييم",
  create: "الابتكار"
};

export async function analyzeLesson(content: string): Promise<LessonAnalysis> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `قم بتحليل المحتوى التعليمي التالي باللغة العربية. 
    استخرج عنواناً مناسباً، ملخصاً شاملاً، المفاهيم الأساسية، وقم بتقسيم المحتوى إلى أجزاء منطقية (أقسام) يمكن توليد أسئلة منها.
    
    المحتوى:
    ${content}
    `,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
          parts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING }
              },
              required: ["id", "title", "description"]
            }
          }
        },
        required: ["title", "summary", "keyConcepts", "parts"]
      }
    }
  });

  return JSON.parse(response.text || "{}");
}

export async function generateQuestions(
  content: string,
  partTitle: string,
  config: GenerationConfig
): Promise<Question[]> {
  const prompt = `بناءً على المحتوى التعليمي التالي (القسم: ${partTitle})، قم بتوليد ${config.count} سؤالاً تعليمياً.
  المستوى المطلوب: ${difficultyMap[config.difficulty]}
  مستويات بلوم المستهدفة: ${config.bloomLevels.map(l => bloomMap[l]).join(", ")}
  أنواع الأسئلة المطلوبة: ${config.types.join(", ")}
  
  المحتوى:
  ${content}
  
  تعليمات هامة جداً (التزام صارم):
  1. يجب أن تكون الأسئلة باللغة العربية الفصحى، دقيقة علمياً، وواضحة.
  2. يمنع منعاً باتاً توليد أي سؤال مقالي أو إنشائي أو سؤال يتطلب كتابة نص طويل.
  3. يجب أن تقتصر الأسئلة فقط على الأنواع التالية:
     - اختيار من متعدد (MCQ): يجب توفير 4 خيارات دقيقة في حقل options.
     - صح وخطأ (True/False): يجب توفير خيارين فقط في حقل options وهما ["صح", "خطأ"].
     - مسائل رياضية: يجب أن تكون اختيار من متعدد مع 4 خيارات عددية في حقل options.
  4. لكل سؤال من أي نوع، يجب ملء حقل الـ options بالخيارات المتاحة.
  5. تأكد من أن حقل الـ answer يحتوي على الإجابة الصحيحة تماماً كما وردت في أحد الخيارات.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            type: { type: Type.STRING, enum: ["mcq", "true_false", "math"] },
            question: { type: Type.STRING },
            options: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Required for mcq and math" },
            answer: { type: Type.STRING },
            explanation: { type: Type.STRING },
            diagramDescription: { type: Type.STRING, description: "Description of a simple educational diagram or visual if needed for the question" }
          },
          required: ["id", "type", "question", "answer"]
        }
      }
    }
  });

  return JSON.parse(response.text || "[]");
}

export async function generateTableOfSpecifications(
  analysis: LessonAnalysis,
  questions: Question[]
): Promise<any> {
  // This could be a separate AI call or a logic-based generation
  // For simplicity and better results, let's ask Gemini to structure it
  const prompt = `بناءً على تحليل الدرس والأسئلة المولدة، قم بإنشاء جدول مواصفات (Table of Specifications).
  الدرس: ${analysis.title}
  عدد الأسئلة: ${questions.length}
  
  المطلوب توزيع الأسئلة على المواضيع ومستويات بلوم وحساب الأوزان النسبية.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rows: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                bloomLevels: {
                  type: Type.OBJECT,
                  properties: {
                    remember: { type: Type.NUMBER },
                    understand: { type: Type.NUMBER },
                    apply: { type: Type.NUMBER },
                    analyze: { type: Type.NUMBER },
                    evaluate: { type: Type.NUMBER },
                    create: { type: Type.NUMBER }
                  }
                },
                total: { type: Type.NUMBER },
                weight: { type: Type.NUMBER }
              }
            }
          },
          totalQuestions: { type: Type.NUMBER }
        }
      }
    }
  });

  return JSON.parse(response.text || "{}");
}
