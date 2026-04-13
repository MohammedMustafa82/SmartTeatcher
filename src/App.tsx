import React, { useState } from 'react';
import { 
  Upload, 
  FileText, 
  Settings, 
  CheckCircle2, 
  ArrowRight, 
  ArrowLeft,
  Loader2,
  BookOpen,
  BrainCircuit,
  FileDown,
  Gamepad2,
  Layers,
  Sparkles,
  RotateCcw,
  Trophy
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from './lib/utils';
import { 
  Question, 
  GenerationConfig, 
  LessonAnalysis, 
  Difficulty, 
  BloomLevel,
  QuestionType 
} from './types';
import { analyzeLesson, generateQuestions, generateTableOfSpecifications } from './services/geminiService';
import { exportToWord } from './services/exportService';
import * as pdfjs from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';
import mammoth from 'mammoth';

// Set worker path for PDF.js using Vite's internal asset loader
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

type Step = 'upload' | 'analyze' | 'settings' | 'review' | 'games' | 'export';

interface GameState {
  type: 'flashcards' | 'matching' | null;
  currentIndex: number;
  isFlipped: boolean;
  score: number;
  completed: boolean;
  matchingPairs: { id: string; text: string; type: 'q' | 'a'; matched: boolean; selected: boolean }[];
  selectedPair: number | null;
}

export default function App() {
  const [currentStep, setCurrentStep] = useState<Step>('upload');
  const [isLoading, setIsLoading] = useState(false);
  const [content, setContent] = useState('');
  const [analysis, setAnalysis] = useState<LessonAnalysis | null>(null);
  const [selectedPartIds, setSelectedPartIds] = useState<string[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showAbout, setShowAbout] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [tos, setTos] = useState<any>(null);
  const [config, setConfig] = useState<GenerationConfig>({
    count: 5,
    difficulty: 'medium',
    bloomLevels: ['understand'],
    types: ['mcq', 'true_false']
  });

  const [gameState, setGameState] = useState<GameState>({
    type: null,
    currentIndex: 0,
    isFlipped: false,
    score: 0,
    completed: false,
    matchingPairs: [],
    selectedPair: null
  });

  const steps = [
    { id: 'upload', title: 'رفع المحتوى', icon: Upload },
    { id: 'analyze', title: 'تحليل الدرس', icon: BookOpen },
    { id: 'settings', title: 'إعدادات الأسئلة', icon: Settings },
    { id: 'review', title: 'المراجعة', icon: BrainCircuit },
    { id: 'games', title: 'ألعاب تعليمية', icon: Gamepad2 },
    { id: 'export', title: 'التصدير', icon: FileDown },
  ];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    try {
      if (file.type === 'application/pdf') {
        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ 
          data: arrayBuffer,
          cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/standard_fonts/'
        });
        const pdf = await loadingTask.promise;
        let text = '';
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          text += content.items.map((item: any) => (item as any).str).join(' ') + '\n';
        }
        if (!text.trim()) {
          throw new Error("لم يتم العثور على نص في ملف PDF. قد يكون الملف عبارة عن صور فقط.");
        }
        setContent(text);
      } else if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        setContent(result.value);
      } else {
        const arrayBuffer = await file.arrayBuffer();
        // Try UTF-8 first
        const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
        try {
          const text = utf8Decoder.decode(arrayBuffer);
          setContent(text);
        } catch (e) {
          // Fallback to Windows-1256 for Arabic text files
          const arabicDecoder = new TextDecoder('windows-1256');
          const text = arabicDecoder.decode(arrayBuffer);
          setContent(text);
        }
      }
    } catch (error) {
      console.error("Error parsing file:", error);
      alert("حدث خطأ أثناء قراءة الملف.");
    } finally {
      setIsLoading(false);
    }
  };

  const startAnalysis = async () => {
    if (!content) return;
    setIsLoading(true);
    try {
      const result = await analyzeLesson(content);
      setAnalysis(result);
      if (result.parts && result.parts.length > 0) {
        setSelectedPartIds([result.parts[0].id]);
      }
      setCurrentStep('analyze');
    } catch (error) {
      console.error("Analysis error:", error);
      alert("حدث خطأ أثناء تحليل الدرس.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateQuestions = async () => {
    if (!analysis) return;
    setIsLoading(true);
    try {
      let contextTitle = analysis.title;
      if (selectedPartIds.length > 0) {
        if (selectedPartIds.length === analysis.parts.length) {
          contextTitle = `كامل الدرس: ${analysis.title}`;
        } else {
          const selectedParts = analysis.parts.filter(p => selectedPartIds.includes(p.id));
          contextTitle = selectedParts.map(p => p.title).join(' و ');
        }
      }
      
      const result = await generateQuestions(content, contextTitle, config);
      
      // Sort questions by type: True/False -> MCQ -> Math
      const typeOrder: Record<string, number> = {
        'true_false': 1,
        'mcq': 2,
        'math': 3
      };
      
      const sortedResult = [...result].sort((a, b) => 
        (typeOrder[a.type] || 99) - (typeOrder[b.type] || 99)
      );

      setQuestions(sortedResult);
      const tosResult = await generateTableOfSpecifications(analysis, sortedResult);
      setTos(tosResult);
      setCurrentStep('review');
    } catch (error) {
      console.error("Generation error:", error);
      alert("حدث خطأ أثناء توليد الأسئلة.");
    } finally {
      setIsLoading(false);
    }
  };

  const initMatchingGame = () => {
    const pairs: any[] = [];
    questions.slice(0, 4).forEach((q) => {
      pairs.push({ id: q.id, text: q.question, type: 'q', matched: false, selected: false });
      pairs.push({ id: q.id, text: q.answer, type: 'a', matched: false, selected: false });
    });
    setGameState({
      ...gameState,
      type: 'matching',
      matchingPairs: pairs.sort(() => Math.random() - 0.5),
      score: 0,
      completed: false,
      selectedPair: null
    });
  };

  const handleMatchClick = (index: number) => {
    if (gameState.matchingPairs[index].matched) return;
    
    const newPairs = [...gameState.matchingPairs];
    
    if (gameState.selectedPair === null) {
      newPairs[index].selected = true;
      setGameState({ ...gameState, matchingPairs: newPairs, selectedPair: index });
    } else {
      const first = newPairs[gameState.selectedPair];
      const second = newPairs[index];
      
      if (gameState.selectedPair === index) {
        newPairs[index].selected = false;
        setGameState({ ...gameState, matchingPairs: newPairs, selectedPair: null });
        return;
      }

      if (first.id === second.id && first.type !== second.type) {
        first.matched = true;
        second.matched = true;
        first.selected = false;
        second.selected = false;
        const allMatched = newPairs.every(p => p.matched);
        setGameState({ 
          ...gameState, 
          matchingPairs: newPairs, 
          selectedPair: null, 
          score: gameState.score + 1,
          completed: allMatched
        });
      } else {
        first.selected = false;
        second.selected = true;
        setGameState({ ...gameState, matchingPairs: newPairs, selectedPair: index });
      }
    }
  };

  const resetApp = () => {
    setCurrentStep('upload');
    setAnalysis(null);
    setQuestions([]);
    setSelectedPartIds([]);
    setContent('');
    setTos(null);
    setGameState({
      type: null,
      currentIndex: 0,
      isFlipped: false,
      score: 0,
      completed: false,
      matchingPairs: [],
      selectedPair: null
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFCFB] text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900">
      <header className="bg-white/80 backdrop-blur-md border-b border-slate-200 py-4 px-6 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-2.5 rounded-2xl shadow-lg shadow-blue-200">
              <BrainCircuit className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">المعلم الذكي</h1>
              <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">إعداد دكتور/ محمد مصطفى</p>
            </div>
          </div>
          <div className="hidden md:flex items-center gap-6">
            <nav className="flex items-center gap-4 text-sm font-medium text-slate-500">
              <span onClick={resetApp} className="hover:text-blue-600 cursor-pointer transition-colors">الرئيسية</span>
              <span onClick={() => setShowAbout(true)} className="hover:text-blue-600 cursor-pointer transition-colors">عن الأداة</span>
              <span onClick={() => setShowContact(true)} className="hover:text-blue-600 cursor-pointer transition-colors">تواصل معنا</span>
            </nav>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-10">
        <div className="mb-12 flex justify-between items-center relative">
          <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-slate-200 -z-10 -translate-y-1/2" />
          {steps.map((step, index) => {
            const Icon = step.icon;
            const isActive = currentStep === step.id;
            const isCompleted = steps.findIndex(s => s.id === currentStep) > index;
            
            return (
              <div key={step.id} className="flex flex-col items-center gap-2 bg-slate-50 px-2">
                <div className={cn(
                  "w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300",
                  isActive ? "bg-blue-600 text-white ring-4 ring-blue-100" : 
                  isCompleted ? "bg-green-500 text-white" : "bg-white border-2 border-slate-200 text-slate-400"
                )}>
                  {isCompleted ? <CheckCircle2 className="w-6 h-6" /> : <Icon className="w-5 h-5" />}
                </div>
                <span className={cn(
                  "text-xs font-bold whitespace-nowrap",
                  isActive ? "text-blue-600" : isCompleted ? "text-green-600" : "text-slate-400"
                )}>
                  {step.title}
                </span>
              </div>
            );
          })}
        </div>

        <div className="bg-white rounded-[2rem] p-8 md:p-12 min-h-[500px] shadow-xl shadow-slate-200/50 border border-slate-100 relative overflow-hidden">
          <AnimatePresence mode="wait">
            {currentStep === 'upload' && (
              <motion.div 
                key="upload"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-12"
              >
                <div className="max-w-3xl mx-auto text-center space-y-6">
                  <motion.div
                    initial={{ scale: 0.9 }}
                    animate={{ scale: 1 }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 text-blue-700 text-sm font-bold border border-blue-100"
                  >
                    <Sparkles className="w-4 h-4" />
                    مساعدك الذكي في العملية التعليمية
                  </motion.div>
                  <h2 className="text-4xl md:text-5xl font-black text-slate-900 leading-tight">
                    حول دروسك إلى <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600">تجربة تفاعلية</span> مذهلة
                  </h2>
                  <p className="text-lg text-slate-500 leading-relaxed max-w-2xl mx-auto">
                    أداة متطورة تعتمد على الذكاء الاصطناعي لتحليل المحتوى التعليمي، توليد أسئلة احترافية، بناء جداول المواصفات، وابتكار ألعاب تعليمية مشوقة في ثوانٍ معدودة.
                  </p>
                </div>

                <div className="grid md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <label className="text-sm font-bold text-slate-700 mr-2">أدخل النص يدوياً</label>
                    <textarea 
                      className="w-full h-72 p-6 rounded-3xl border-2 border-slate-100 focus:border-blue-500 focus:ring-4 focus:ring-blue-50 outline-none transition-all resize-none bg-slate-50/50 text-slate-700 leading-relaxed"
                      placeholder="انسخ نص الدرس هنا للبدء في التحليل..."
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                    />
                  </div>
                  <div className="space-y-3">
                    <label className="text-sm font-bold text-slate-700 mr-2">أو ارفع ملفاً</label>
                    <div className="relative group h-72 border-2 border-dashed border-slate-200 rounded-3xl flex flex-col items-center justify-center gap-6 bg-white hover:bg-slate-50 hover:border-blue-400 transition-all cursor-pointer overflow-hidden">
                      <input type="file" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" onChange={handleFileUpload} accept=".pdf,.docx,.txt" />
                      <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                        <Upload className="w-8 h-8" />
                      </div>
                      <div className="text-center">
                        <p className="font-bold text-slate-700 text-lg">انقر لرفع ملف</p>
                        <p className="text-sm text-slate-400 mt-1">يدعم PDF, Word, Text</p>
                      </div>
                      {isLoading && (
                        <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center z-20">
                          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex justify-center pt-4">
                  <button 
                    onClick={startAnalysis} 
                    disabled={!content || isLoading} 
                    className="group bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white px-12 py-5 rounded-2xl font-bold flex items-center gap-3 transition-all shadow-xl shadow-blue-200 hover:shadow-blue-300 hover:-translate-y-1 active:translate-y-0"
                  >
                    {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
                    تحليل المحتوى والبدء
                    <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 'analyze' && analysis && (
              <motion.div 
                key="analyze"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-10"
              >
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                  <div className="space-y-2">
                    <span className="text-blue-600 font-bold text-sm uppercase tracking-widest">نتائج التحليل</span>
                    <h2 className="text-3xl font-black text-slate-900">{analysis.title}</h2>
                  </div>
                  <button 
                    onClick={() => setCurrentStep('settings')} 
                    disabled={selectedPartIds.length === 0} 
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white px-8 py-4 rounded-2xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all hover:-translate-y-1"
                  >
                    متابعة للإعدادات
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid md:grid-cols-3 gap-8">
                  <div className="md:col-span-2 space-y-8">
                    <div className="bg-gradient-to-br from-slate-50 to-white p-8 rounded-[2rem] border border-slate-100 shadow-inner">
                      <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                        <FileText className="w-5 h-5 text-blue-600" />
                        ملخص الدرس
                      </h3>
                      <p className="text-slate-600 leading-relaxed text-lg">{analysis.summary}</p>
                    </div>
                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <h3 className="font-bold text-lg flex items-center gap-2">
                          <Layers className="w-5 h-5 text-blue-600" />
                          أقسام الدرس المستخرجة
                        </h3>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => setSelectedPartIds(analysis.parts.map(p => p.id))}
                            className="text-xs font-bold text-blue-600 hover:bg-blue-50 px-3 py-1.5 rounded-lg transition-colors"
                          >
                            تحديد الكل
                          </button>
                          <button 
                            onClick={() => setSelectedPartIds([])}
                            className="text-xs font-bold text-slate-400 hover:bg-slate-50 px-3 py-1.5 rounded-lg transition-colors"
                          >
                            إلغاء التحديد
                          </button>
                        </div>
                      </div>
                      <div className="grid gap-4">
                        {analysis.parts.map((part) => {
                          const isSelected = selectedPartIds.includes(part.id);
                          return (
                            <button 
                              key={part.id} 
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedPartIds(selectedPartIds.filter(id => id !== part.id));
                                } else {
                                  setSelectedPartIds([...selectedPartIds, part.id]);
                                }
                              }} 
                              className={cn(
                                "w-full text-right p-6 rounded-2xl border-2 transition-all flex justify-between items-center group", 
                                isSelected ? "border-blue-500 bg-blue-50/50 ring-4 ring-blue-50" : "border-slate-100 bg-white hover:border-slate-200"
                              )}
                            >
                              <div className="space-y-1">
                                <h4 className={cn("font-bold transition-colors", isSelected ? "text-blue-600" : "text-slate-800 group-hover:text-blue-600")}>{part.title}</h4>
                                <p className="text-sm text-slate-500">{part.description}</p>
                              </div>
                              <div className={cn(
                                "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                                isSelected ? "bg-blue-600 border-blue-600 text-white" : "border-slate-200"
                              )}>
                                {isSelected && <CheckCircle2 className="w-4 h-4" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-6">
                    <div className="bg-blue-600 text-white p-8 rounded-[2rem] shadow-xl shadow-blue-200 space-y-6">
                      <h3 className="font-bold text-xl">نصيحة ذكية</h3>
                      <p className="text-blue-50 leading-relaxed">
                        لقد قمنا بتقسيم الدرس إلى أجزاء منطقية. اختر القسم الذي تريد التركيز عليه لتوليد أسئلة أكثر دقة وتخصصاً.
                      </p>
                      <div className="pt-4 border-t border-blue-500/30">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-blue-500 flex items-center justify-center">
                            <Sparkles className="w-5 h-5" />
                          </div>
                          <span className="text-sm font-medium">جاهز للخطوة التالية</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {currentStep === 'settings' && (
              <motion.div 
                key="settings"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="space-y-10 max-w-4xl mx-auto"
              >
                <div className="text-center space-y-3">
                  <h2 className="text-3xl font-black text-slate-900">تخصيص الأسئلة</h2>
                  <p className="text-slate-500 text-lg">حدد المعايير المطلوبة لتوليد تجربة تعليمية مثالية</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-10 bg-slate-50/50 p-10 rounded-[2.5rem] border border-slate-100">
                  <div className="space-y-4">
                    <label className="block text-sm font-bold text-slate-700 mr-2">عدد الأسئلة</label>
                    <div className="relative">
                      <input 
                        type="number" 
                        min="1" 
                        max="20"
                        value={config.count}
                        onChange={(e) => setConfig({...config, count: parseInt(e.target.value)})}
                        className="w-full p-5 rounded-2xl border-2 border-slate-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-50 outline-none transition-all bg-white font-bold text-lg"
                      />
                      <div className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400">سؤال</div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <label className="block text-sm font-bold text-slate-700 mr-2">مستوى الصعوبة</label>
                    <div className="flex p-1.5 bg-white rounded-2xl border-2 border-slate-200">
                      {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                        <button
                          key={d}
                          onClick={() => setConfig({...config, difficulty: d})}
                          className={cn(
                            "flex-1 py-3 rounded-xl font-bold transition-all",
                            config.difficulty === d ? "bg-blue-600 text-white shadow-lg shadow-blue-200" : "text-slate-500 hover:bg-slate-50"
                          )}
                        >
                          {d === 'easy' ? 'سهل' : d === 'medium' ? 'متوسط' : 'صعب'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 md:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mr-2">مستويات بلوم المعرفية</label>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {(['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'] as BloomLevel[]).map((b) => (
                        <button
                          key={b}
                          onClick={() => {
                            const levels = config.bloomLevels.includes(b) 
                              ? config.bloomLevels.filter(i => i !== b)
                              : [...config.bloomLevels, b];
                            if (levels.length > 0) setConfig({...config, bloomLevels: levels});
                          }}
                          className={cn(
                            "py-4 rounded-2xl border-2 text-sm font-bold transition-all flex items-center justify-center gap-3",
                            config.bloomLevels.includes(b) ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-200" : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
                          )}
                        >
                          <div className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center", config.bloomLevels.includes(b) ? "bg-white border-white text-blue-600" : "border-slate-200")}>
                            {config.bloomLevels.includes(b) && <CheckCircle2 className="w-3 h-3" />}
                          </div>
                          {b === 'remember' ? 'تذكر' : b === 'understand' ? 'فهم' : b === 'apply' ? 'تطبيق' : b === 'analyze' ? 'تحليل' : b === 'evaluate' ? 'تقييم' : 'ابتكار'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 md:col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mr-2">أنواع الأسئلة</label>
                    <div className="flex flex-wrap gap-3">
                      {(['mcq', 'true_false', 'math'] as QuestionType[]).map((t) => (
                        <button
                          key={t}
                          onClick={() => {
                            const types = config.types.includes(t) 
                              ? config.types.filter(i => i !== t)
                              : [...config.types, t];
                            if (types.length > 0) setConfig({...config, types});
                          }}
                          className={cn(
                            "px-8 py-4 rounded-2xl border-2 font-bold transition-all flex items-center gap-3",
                            config.types.includes(t) ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-200" : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
                          )}
                        >
                          <div className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center", config.types.includes(t) ? "bg-white border-white text-blue-600" : "border-slate-200")}>
                            {config.types.includes(t) && <CheckCircle2 className="w-3 h-3" />}
                          </div>
                          {t === 'mcq' ? 'اختيار من متعدد' : t === 'true_false' ? 'صح/خطأ' : 'مسائل رياضية'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-center gap-6 pt-4">
                  <button 
                    onClick={() => setCurrentStep('analyze')}
                    className="px-10 py-5 rounded-2xl font-bold text-slate-500 hover:bg-slate-100 transition-all"
                  >
                    رجوع للتحليل
                  </button>
                  <button 
                    onClick={handleGenerateQuestions}
                    disabled={isLoading}
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 text-white px-12 py-5 rounded-2xl font-bold flex items-center gap-3 transition-all shadow-xl shadow-blue-200 hover:-translate-y-1"
                  >
                    {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <BrainCircuit className="w-5 h-5" />}
                    توليد الأسئلة الآن
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 'review' && (
              <motion.div 
                key="review"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-10"
              >
                <div className="flex flex-col md:flex-row justify-between items-center gap-6">
                  <div className="space-y-1">
                    <h2 className="text-3xl font-black text-slate-900">مراجعة الأسئلة</h2>
                    <p className="text-slate-500">راجع الأسئلة المولدة وقم بتعديلها إذا لزم الأمر</p>
                  </div>
                  <div className="flex gap-3">
                    <button 
                      onClick={handleGenerateQuestions}
                      className="bg-white border-2 border-slate-200 px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:border-blue-500 hover:text-blue-600 transition-all"
                    >
                      <RotateCcw className={cn("w-4 h-4", isLoading && "animate-spin")} />
                      إعادة التوليد
                    </button>
                  </div>
                </div>

                <div className="grid gap-6">
                  {questions.map((q, idx) => (
                    <motion.div 
                      key={q.id} 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0, transition: { delay: idx * 0.1 } }}
                      className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-md transition-all space-y-6 group"
                    >
                      <div className="flex justify-between items-start">
                        <div className="flex items-center gap-3">
                          <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-lg">
                            {idx + 1}
                          </span>
                          <span className="bg-slate-100 text-slate-600 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
                            {q.type === 'mcq' ? 'اختيار من متعدد' : q.type === 'true_false' ? 'صح/خطأ' : 'مسألة رياضية'}
                          </span>
                        </div>
                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button className="p-2 text-slate-400 hover:text-blue-600 transition-colors"><Settings className="w-5 h-5" /></button>
                        </div>
                      </div>
                      
                      <h4 className="text-xl font-bold text-slate-800 leading-relaxed">{q.question}</h4>

                      {q.options && q.options.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {q.options.map((opt, optIdx) => (
                            <div key={optIdx} className={cn(
                              "flex items-center gap-4 p-5 rounded-2xl border-2 transition-all",
                              q.answer === opt ? "bg-green-50 border-green-200 ring-4 ring-green-50" : "bg-slate-50/50 border-slate-100"
                            )}>
                              <span className={cn(
                                "w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold",
                                q.answer === opt ? "bg-green-500 text-white" : "bg-white border border-slate-200 text-slate-400"
                              )}>
                                {String.fromCharCode(65 + optIdx)}
                              </span>
                              <span className="font-medium">{opt}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="pt-6 border-t border-slate-50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div className="flex items-center gap-3 p-3 bg-green-50 rounded-xl">
                          <CheckCircle2 className="w-5 h-5 text-green-600" />
                          <span className="font-bold text-green-700">الإجابة:</span>
                          <span className="font-medium text-green-900">{q.answer}</span>
                        </div>
                        {q.explanation && (
                          <p className="text-sm text-slate-400 italic max-w-md">
                            💡 {q.explanation}
                          </p>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-center gap-4 pt-8">
                  <button 
                    onClick={() => setCurrentStep('settings')}
                    className="px-8 py-4 rounded-2xl font-bold text-slate-500 hover:bg-slate-100 transition-all"
                  >
                    رجوع للإعدادات
                  </button>
                  <button 
                    onClick={() => setCurrentStep('games')} 
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-4 rounded-2xl font-bold flex items-center gap-3 shadow-xl shadow-indigo-200 hover:-translate-y-1"
                  >
                    <Gamepad2 className="w-5 h-5" />
                    ألعاب تعليمية
                  </button>
                  <button 
                    onClick={() => setCurrentStep('export')} 
                    className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-4 rounded-2xl font-bold flex items-center gap-3 shadow-xl shadow-blue-200 hover:-translate-y-1"
                  >
                    متابعة للتصدير
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 'games' && (
              <motion.div 
                key="games"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="space-y-10"
              >
                <div className="text-center space-y-3">
                  <h2 className="text-3xl font-black text-slate-900">الألعاب التعليمية</h2>
                  <p className="text-slate-500 text-lg">اختر نوع اللعبة لبدء تجربة تعليمية ممتعة</p>
                </div>

                {!gameState.type ? (
                  <div className="grid md:grid-cols-2 gap-8 max-w-4xl mx-auto">
                    <button 
                      onClick={() => setGameState({ ...gameState, type: 'flashcards', currentIndex: 0, isFlipped: false, completed: false })}
                      className="p-10 rounded-[2.5rem] border-2 border-slate-100 hover:border-blue-500 hover:bg-blue-50 transition-all group text-center space-y-6"
                    >
                      <div className="w-20 h-20 bg-blue-100 text-blue-600 rounded-3xl flex items-center justify-center mx-auto group-hover:scale-110 transition-transform">
                        <Layers className="w-10 h-10" />
                      </div>
                      <div className="space-y-2">
                        <h3 className="text-2xl font-bold text-slate-800">البطاقات التعليمية</h3>
                        <p className="text-slate-500 leading-relaxed">طريقة رائعة للمراجعة السريعة وتثبيت المعلومات الأساسية.</p>
                      </div>
                    </button>

                    <button 
                      onClick={initMatchingGame}
                      className="p-10 rounded-[2.5rem] border-2 border-slate-100 hover:border-indigo-500 hover:bg-indigo-50 transition-all group text-center space-y-6"
                    >
                      <div className="w-20 h-20 bg-indigo-100 text-indigo-600 rounded-3xl flex items-center justify-center mx-auto group-hover:scale-110 transition-transform">
                        <Gamepad2 className="w-10 h-10" />
                      </div>
                      <div className="space-y-2">
                        <h3 className="text-2xl font-bold text-slate-800">لعبة التوصيل</h3>
                        <p className="text-slate-500 leading-relaxed">اختبر سرعة بديهتك بربط الأسئلة بإجاباتها الصحيحة.</p>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="max-w-3xl mx-auto space-y-8">
                    <div className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl border border-slate-100">
                      <button onClick={() => setGameState({ ...gameState, type: null })} className="text-slate-500 hover:text-red-600 font-bold flex items-center gap-2">
                        <ArrowLeft className="w-4 h-4" />
                        تغيير اللعبة
                      </button>
                      <div className="flex items-center gap-4">
                        {gameState.type === 'matching' && (
                          <span className="bg-indigo-100 text-indigo-700 px-4 py-1.5 rounded-full font-bold text-sm">
                            النقاط: {gameState.score}
                          </span>
                        )}
                        <span className="text-slate-400 font-bold">
                          {gameState.type === 'flashcards' ? `البطاقة ${gameState.currentIndex + 1} من ${questions.length}` : 'لعبة التوصيل'}
                        </span>
                      </div>
                    </div>

                    {gameState.type === 'flashcards' && (
                      <div className="space-y-10">
                        {gameState.completed ? (
                          <motion.div 
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="text-center space-y-6 py-10"
                          >
                            <div className="w-24 h-24 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto">
                              <CheckCircle2 className="w-12 h-12" />
                            </div>
                            <div className="space-y-2">
                              <h3 className="text-3xl font-black text-slate-900">أنهيت المراجعة!</h3>
                              <p className="text-slate-500 text-lg">لقد مررت على جميع البطاقات التعليمية بنجاح.</p>
                            </div>
                            <div className="flex flex-wrap justify-center gap-4">
                              <button 
                                onClick={() => setGameState({ ...gameState, currentIndex: 0, isFlipped: false, completed: false })} 
                                className="bg-blue-600 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-blue-700 transition-all"
                              >
                                إعادة المراجعة
                              </button>
                              <button 
                                onClick={() => setGameState({ ...gameState, type: null })} 
                                className="bg-indigo-600 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-indigo-700 transition-all"
                              >
                                تجربة لعبة أخرى
                              </button>
                              <button 
                                onClick={() => setCurrentStep('export')} 
                                className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-slate-800 transition-all"
                              >
                                الذهاب للتصدير
                              </button>
                            </div>
                          </motion.div>
                        ) : (
                          <>
                            <div 
                              className="relative h-80 w-full perspective-1000 cursor-pointer"
                              onClick={() => setGameState({ ...gameState, isFlipped: !gameState.isFlipped })}
                            >
                              <motion.div 
                                className="w-full h-full relative preserve-3d transition-all duration-500"
                                animate={{ rotateY: gameState.isFlipped ? 180 : 0 }}
                                transition={{ type: 'spring', stiffness: 260, damping: 20 }}
                              >
                                {/* Front */}
                                <div className="absolute inset-0 backface-hidden bg-white border-4 border-blue-100 rounded-[3rem] shadow-xl flex flex-col items-center justify-center p-12 text-center space-y-6">
                                  <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
                                    <Sparkles className="w-6 h-6" />
                                  </div>
                                  <h3 className="text-2xl font-bold text-slate-800 leading-relaxed">{questions[gameState.currentIndex]?.question}</h3>
                                  <p className="text-sm text-blue-400 font-bold uppercase tracking-widest">انقر للقلب ورؤية الإجابة</p>
                                </div>
                                {/* Back */}
                                <div className="absolute inset-0 backface-hidden bg-blue-600 rounded-[3rem] shadow-xl flex flex-col items-center justify-center p-12 text-center space-y-6 rotate-y-180">
                                  <div className="w-12 h-12 bg-white/20 text-white rounded-2xl flex items-center justify-center">
                                    <CheckCircle2 className="w-6 h-6" />
                                  </div>
                                  <h3 className="text-2xl font-bold text-white leading-relaxed">{questions[gameState.currentIndex]?.answer}</h3>
                                  <p className="text-sm text-blue-200 font-bold uppercase tracking-widest">الإجابة الصحيحة</p>
                                </div>
                              </motion.div>
                            </div>

                            <div className="flex justify-center gap-4">
                              <button 
                                disabled={gameState.currentIndex === 0}
                                onClick={() => setGameState({ ...gameState, currentIndex: gameState.currentIndex - 1, isFlipped: false })}
                                className="p-5 rounded-2xl border-2 border-slate-200 text-slate-500 hover:border-blue-500 hover:text-blue-600 disabled:opacity-30 transition-all"
                              >
                                <ArrowLeft className="w-6 h-6" />
                              </button>
                              <button 
                                onClick={() => {
                                  if (gameState.currentIndex === questions.length - 1) {
                                    setGameState({ ...gameState, completed: true });
                                  } else {
                                    setGameState({ ...gameState, currentIndex: gameState.currentIndex + 1, isFlipped: false });
                                  }
                                }}
                                className="bg-blue-600 text-white px-10 py-5 rounded-2xl font-bold flex items-center gap-3 shadow-lg hover:bg-blue-700 disabled:bg-slate-200 transition-all"
                              >
                                {gameState.currentIndex === questions.length - 1 ? 'إنهاء المراجعة' : 'البطاقة التالية'}
                                <ArrowRight className="w-5 h-5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {gameState.type === 'matching' && (
                      <div className="space-y-8">
                        {gameState.completed ? (
                          <motion.div 
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="text-center space-y-6 py-10"
                          >
                            <div className="w-24 h-24 bg-yellow-100 text-yellow-600 rounded-full flex items-center justify-center mx-auto">
                              <Trophy className="w-12 h-12" />
                            </div>
                            <div className="space-y-2">
                              <h3 className="text-3xl font-black text-slate-900">أحسنت صنعاً!</h3>
                              <p className="text-slate-500 text-lg">لقد قمت بتوصيل جميع الأزواج بنجاح.</p>
                            </div>
                            <div className="flex flex-wrap justify-center gap-4">
                              <button 
                                onClick={initMatchingGame} 
                                className="bg-indigo-600 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-indigo-700 transition-all"
                              >
                                إعادة اللعب
                              </button>
                              <button 
                                onClick={() => setGameState({ ...gameState, type: null })} 
                                className="bg-blue-600 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-blue-700 transition-all"
                              >
                                تجربة لعبة أخرى
                              </button>
                              <button 
                                onClick={() => setCurrentStep('export')} 
                                className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-slate-800 transition-all"
                              >
                                الذهاب للتصدير
                              </button>
                            </div>
                          </motion.div>
                        ) : (
                          <div className="grid grid-cols-2 gap-4">
                            {gameState.matchingPairs.map((pair, idx) => (
                              <button
                                key={idx}
                                onClick={() => handleMatchClick(idx)}
                                disabled={pair.matched}
                                className={cn(
                                  "p-6 rounded-2xl border-2 text-sm font-medium transition-all min-h-[100px] flex items-center justify-center text-center leading-relaxed",
                                  pair.matched ? "bg-green-50 border-green-200 text-green-700 opacity-50" :
                                  pair.selected ? "bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-200 scale-105" :
                                  "bg-white border-slate-100 text-slate-700 hover:border-indigo-300"
                                )}
                              >
                                {pair.text}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-center gap-6 pt-8">
                  <button 
                    onClick={() => setCurrentStep('review')}
                    className="px-10 py-5 rounded-2xl font-bold text-slate-500 hover:bg-slate-100 transition-all"
                  >
                    رجوع للمراجعة
                  </button>
                  <button 
                    onClick={() => setCurrentStep('export')} 
                    className="bg-blue-600 hover:bg-blue-700 text-white px-12 py-5 rounded-2xl font-bold flex items-center gap-3 shadow-xl shadow-blue-200 hover:-translate-y-1"
                  >
                    متابعة للتصدير
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </motion.div>
            )}

            {currentStep === 'export' && (
              <motion.div 
                key="export"
                initial={{ opacity: 0, scale: 1.1 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.1 }}
                className="text-center space-y-12"
              >
                <div className="space-y-4">
                  <div className="w-24 h-24 bg-green-100 text-green-600 rounded-[2rem] flex items-center justify-center mx-auto mb-6 shadow-lg shadow-green-100 rotate-12">
                    <CheckCircle2 className="w-12 h-12" />
                  </div>
                  <h2 className="text-4xl font-black text-slate-900">جاهز للتصدير!</h2>
                  <p className="text-lg text-slate-500">تم تجهيز الأسئلة، الملخص، وجدول المواصفات بنجاح.</p>
                </div>

                <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
                  <button 
                    onClick={() => analysis && exportToWord(analysis, questions)}
                    className="p-8 rounded-[2.5rem] border-2 border-slate-100 hover:border-blue-500 hover:bg-blue-50 transition-all group flex flex-col items-center gap-6 shadow-sm hover:shadow-xl hover:shadow-blue-100"
                  >
                    <div className="bg-blue-100 p-5 rounded-[1.5rem] group-hover:bg-blue-600 group-hover:text-white transition-all duration-300 group-hover:rotate-12">
                      <FileText className="w-10 h-10 text-blue-600 group-hover:text-white" />
                    </div>
                    <div className="text-center space-y-2">
                      <h3 className="font-bold text-2xl text-slate-800">تصدير Word</h3>
                      <p className="text-slate-400">ملف قابل للتعديل ومنسق</p>
                    </div>
                  </button>

                  <button 
                    onClick={() => setCurrentStep('games')}
                    className="p-8 rounded-[2.5rem] border-2 border-slate-100 hover:border-indigo-500 hover:bg-indigo-50 transition-all group flex flex-col items-center gap-6 shadow-sm hover:shadow-xl hover:shadow-indigo-100"
                  >
                    <div className="bg-indigo-100 p-5 rounded-[1.5rem] group-hover:bg-indigo-600 group-hover:text-white transition-all duration-300 group-hover:-rotate-12">
                      <Gamepad2 className="w-10 h-10 text-indigo-600 group-hover:text-white" />
                    </div>
                    <div className="text-center space-y-2">
                      <h3 className="font-bold text-2xl text-slate-800">ألعاب تعليمية</h3>
                      <p className="text-slate-400">تحويل المحتوى لألعاب تفاعلية</p>
                    </div>
                  </button>
                </div>

                <div className="flex flex-col items-center gap-6 pt-6">
                  <button 
                    onClick={() => {
                      setCurrentStep('upload');
                      setQuestions([]);
                      setAnalysis(null);
                      setContent('');
                    }}
                    className="text-slate-400 hover:text-blue-600 font-bold transition-all flex items-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    بدء درس جديد بالكامل
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      <footer className="py-12 px-6 text-center text-slate-400 text-sm border-t border-slate-100 bg-white">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex justify-center gap-6 mb-4">
            <span className="hover:text-blue-600 cursor-pointer transition-colors">سياسة الخصوصية</span>
            <span className="hover:text-blue-600 cursor-pointer transition-colors">شروط الاستخدام</span>
            <span className="hover:text-blue-600 cursor-pointer transition-colors">المساعدة</span>
          </div>
          <p className="font-medium">
            &copy; {new Date().getFullYear()} المعلم الذكي - جميع الحقوق محفوظة
          </p>
          <p className="text-[10px] uppercase tracking-[0.2em] font-bold text-slate-300">
            تم التطوير لدعم الابتكار في التعليم الرقمي
          </p>
        </div>
      </footer>

      {/* Modals */}
      <AnimatePresence>
        {showAbout && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setShowAbout(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-[2.5rem] p-10 max-w-lg w-full shadow-2xl space-y-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center">
                <h3 className="text-2xl font-black text-slate-900">عن الأداة</h3>
                <button onClick={() => setShowAbout(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <RotateCcw className="w-6 h-6 text-slate-400 rotate-45" />
                </button>
              </div>
              <p className="text-slate-600 leading-relaxed text-lg">
                المعلم الذكي هي أداة تعليمية متطورة تعتمد على الذكاء الاصطناعي لمساعدة المعلمين في إنشاء اختبارات سريعة، مراجعات شاملة، وأوراق عمل احترافية في ثوانٍ معدودة. تهدف الأداة إلى توفير الوقت والجهد مع ضمان جودة تعليمية عالية وفق معايير تربوية حديثة.
              </p>
              <button onClick={() => setShowAbout(false)} className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold">إغلاق</button>
            </motion.div>
          </motion.div>
        )}

        {showContact && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setShowContact(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-[2.5rem] p-10 max-w-lg w-full shadow-2xl space-y-8"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center">
                <h3 className="text-2xl font-black text-slate-900">تواصل معنا</h3>
                <button onClick={() => setShowContact(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <RotateCcw className="w-6 h-6 text-slate-400 rotate-45" />
                </button>
              </div>
              
              <div className="space-y-6">
                <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm text-slate-400 font-bold">المعد</p>
                    <p className="font-bold text-slate-900">د. محمد مصطفى</p>
                  </div>
                </div>

                <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="w-12 h-12 bg-green-100 text-green-600 rounded-xl flex items-center justify-center">
                    <Gamepad2 className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm text-slate-400 font-bold">أرقام التواصل</p>
                    <p className="font-bold text-slate-900" dir="ltr">0021001272490</p>
                    <p className="font-bold text-slate-900" dir="ltr">096563792809</p>
                  </div>
                </div>

                <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm text-slate-400 font-bold">الموقع</p>
                    <p className="font-bold text-slate-900">المملكة العربية السعودية</p>
                  </div>
                </div>
              </div>

              <button onClick={() => setShowContact(false)} className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold">إغلاق</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
