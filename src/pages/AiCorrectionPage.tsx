import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Crop,
  Edit3,
  FileJson,
  FileText,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import {
  extractStreamingPreview,
  requestGradeTranslationStream,
  requestOcrAndGradeStream,
  requestParseCoolEnglish,
} from '../lib/apiClient';
import { uploadImageToFirebaseStorage } from '../lib/repository';
import { ImageCropRotateModal } from '../components/ImageCropRotateModal';
import { SentenceDiffView } from '../components/SentenceDiffView';
import {
  CoolEnglishParsedPayload,
  ERROR_CATEGORY_LABELS_ZH,
  StructuredCorrectionPayload,
} from '../types/domain';
import {
  extractJsonFromText,
  SCORE_PRACTICE_DISCLAIMER,
  validateCoolEnglishPayload,
  validateStructuredCorrection,
} from '../utils/geminiValidation';
import {
  ProcessedImageResult,
  processImageForAi,
  transformImageForAi,
} from '../utils/imageProcessing';

type CorrectionTab = 'upload' | 'cool-english' | 'gemini-import';

interface PreviewImage {
  id: string;
  file: File;
  previewUrl: string;
  base64Data: string;
  mimeType: string;
  width: number;
  height: number;
  sizeKB: number;
  contrastEnhanced: boolean;
  role: 'question' | 'answer' | 'reference' | 'cool_english';
}

const GEMINI_JSON_PROMPT = `請幫我批改這題台灣學測英文手寫翻譯（若我有上傳照片，請先精確辨識中文題目與我的手寫英文原文）。
請嚴格遵守以下規則：
1. 絕對不可幫我修改 original_answer 的原始英文文字；看不清楚的字請列出於 low_confidence_tokens，不得猜測補字。
2. 若原句完全正確，is_fully_correct 請設為 true 且 errors 設為 []。
3. 請同時提供 basic_correction（忠於原意的學測標準版）與 advanced_correction（更自然進階版）。
4. 請只輸出符合下列 JSON Schema 的純 JSON：

{
  "question_text": "中文題目",
  "original_answer": "使用者原本寫的英文句子（一字不改）",
  "ocr_confidence": 0.95,
  "low_confidence_tokens": [],
  "is_fully_correct": false,
  "grading": {
    "estimated_score": 3,
    "max_score": 4,
    "reasoning": ["語意完整但有時態誤差"],
    "deduction_reasons": ["過去時間副詞與動詞時態不一致"],
    "priority_improvements": ["留意時間副詞提示的動詞時態"],
    "gsat_reference_answer": "學測參考標準答案"
  },
  "basic_correction": "基礎標準修正版",
  "advanced_correction": "進階自然表達版",
  "errors": [
    {
      "error_id": "err_1",
      "original_segment": "錯誤片段",
      "corrected_segment": "修正片段",
      "error_category": "Tense Error",
      "sub_category": "Simple Past",
      "explanation_zh": "詳細繁體中文原因說明",
      "grammar_rule": "文法規則摘要",
      "learning_tip": "考前記憶提示",
      "examples": [
        { "english": "Example sentence.", "chinese": "中文翻譯。" }
      ],
      "confidence": 0.98
    }
  ],
  "overall_feedback": "整體評語與複習建議"
}`;

const GEMINI_APP_PHOTO_PROMPT = `這是我寫的學測英文翻譯題目與手寫作答照片。請先逐字辨識我的手寫英文（看不清楚請標記 [?] 不要擅自改對），再依學測翻譯批改標準指出所有文法、拼字、時態、搭配詞與中式英文問題，並嚴格使用 JSON 格式回覆（包含 question_text, original_answer, ocr_confidence, grading, basic_correction, advanced_correction, errors, overall_feedback）以便我匯入 SentenceBloom 複習系統。`;

function makeImageId(): string {
  return `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const AiCorrectionPage: React.FC<{ initialTab?: CorrectionTab }> = ({
  initialTab = 'upload',
}) => {
  const { authMode, activeUserId, serverHealth, saveCorrectionResult, saveCoolEnglishEssay } =
    useAppState();
  const [tab, setTab] = useState<CorrectionTab>(initialTab);

  // Refs for one-handed mobile upload & camera
  const albumInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // --- Tab 1: Upload + Combined OCR + Grade ---
  const [images, setImages] = useState<PreviewImage[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [transformingImageId, setTransformingImageId] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<PreviewImage | null>(null);

  const [isAiRunning, setIsAiRunning] = useState(false);
  const [aiStageText, setAiStageText] = useState('準備辨識手寫筆記...');
  const [streamedChars, setStreamedChars] = useState(0);
  const [streamingRaw, setStreamingRaw] = useState('');

  const [questionText, setQuestionText] = useState('');
  const [originalAnswer, setOriginalAnswer] = useState('');
  const [teacherRef, setTeacherRef] = useState('');
  const [lowConfidenceTokens, setLowConfidenceTokens] = useState<string[]>([]);
  const [ocrConfidence, setOcrConfidence] = useState<number>(1);
  const [editingTokenIndex, setEditingTokenIndex] = useState<number | null>(null);
  const [editingTokenValue, setEditingTokenValue] = useState('');
  const [answerDirtyAfterGrade, setAnswerDirtyAfterGrade] = useState(false);

  const [gradedResult, setGradedResult] = useState<StructuredCorrectionPayload | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastRunMode, setLastRunMode] = useState<'combined' | 'regrade' | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // --- Tab 2: Cool English Import ---
  const [ceImages, setCeImages] = useState<PreviewImage[]>([]);
  const [ceTitle, setCeTitle] = useState('');
  const [ceOriginalEssay, setCeOriginalEssay] = useState('');
  const [ceRawFeedback, setCeRawFeedback] = useState('');
  const [ceCorrectedEssay, setCeCorrectedEssay] = useState('');
  const [ceScoreSummary, setCeScoreSummary] = useState('');
  const [ceLoading, setCeLoading] = useState(false);
  const [ceError, setCeError] = useState<string | null>(null);
  const [cePreview, setCePreview] = useState<CoolEnglishParsedPayload | null>(null);
  const [ceSaveMsg, setCeSaveMsg] = useState<string | null>(null);

  // --- Tab 3: Gemini JSON Import ---
  const [copiedPrompt, setCopiedPrompt] = useState<'json' | 'photo' | null>(null);
  const [geminiRawInput, setGeminiRawInput] = useState('');
  const [geminiParseError, setGeminiParseError] = useState<string | null>(null);
  const [geminiPreview, setGeminiPreview] = useState<StructuredCorrectionPayload | null>(null);
  const [geminiDuplicateHint, setGeminiDuplicateHint] = useState<string | null>(null);
  const [geminiSaveMsg, setGeminiSaveMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const streamingPreview = useMemo(
    () => (streamingRaw ? extractStreamingPreview(streamingRaw) : null),
    [streamingRaw]
  );

  const answerTokens = useMemo(
    () => (originalAnswer.trim() ? originalAnswer.trim().split(/\s+/) : []),
    [originalAnswer]
  );

  const lowConfidenceSet = useMemo(
    () => new Set(lowConfidenceTokens.map((t) => t.trim().toLowerCase()).filter(Boolean)),
    [lowConfidenceTokens]
  );

  const handleSelectImages = async (
    files: FileList | null,
    target: 'translation' | 'cool_english'
  ) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    setCeError(null);
    setCompressing(true);

    const allowed = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
    const nextList: PreviewImage[] = [];

    try {
      for (const file of Array.from(files).slice(0, 4)) {
        const mime = file.type.toLowerCase();
        if (mime && !allowed.has(mime)) {
          const msg = `檔案 ${file.name} 格式不支援，僅接受 JPG、JPEG、PNG 或 WEBP。`;
          if (target === 'translation') setUploadError(msg);
          else setCeError(msg);
          continue;
        }
        if (file.size > 20 * 1024 * 1024) {
          const msg = `圖片 ${file.name} 超過 20 MB，請先裁切再上傳。`;
          if (target === 'translation') setUploadError(msg);
          else setCeError(msg);
          continue;
        }

        const processed: ProcessedImageResult = await processImageForAi(file, {
          enhanceContrast: target === 'translation',
        });

        nextList.push({
          id: makeImageId(),
          file: processed.file,
          previewUrl: processed.previewUrl,
          base64Data: processed.base64Data,
          mimeType: processed.mimeType,
          width: processed.width,
          height: processed.height,
          sizeKB: processed.sizeKB,
          contrastEnhanced: processed.contrastEnhanced,
          role: target === 'cool_english' ? 'cool_english' : 'answer',
        });
      }

      if (target === 'translation') {
        setImages((prev) => [...prev, ...nextList].slice(0, 4));
      } else {
        setCeImages((prev) => [...prev, ...nextList].slice(0, 4));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '圖片壓縮前處理失敗，請換張照片重試。';
      if (target === 'translation') setUploadError(msg);
      else setCeError(msg);
    } finally {
      setCompressing(false);
    }
  };

  const replaceImageWithResult = (imageId: string, result: ProcessedImageResult) => {
    setImages((prev) =>
      prev.map((img) => {
        if (img.id !== imageId) return img;
        URL.revokeObjectURL(img.previewUrl);
        return {
          ...img,
          file: result.file,
          previewUrl: result.previewUrl,
          base64Data: result.base64Data,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          sizeKB: result.sizeKB,
          contrastEnhanced: result.contrastEnhanced,
        };
      })
    );
  };

  const handleQuickRotate = async (img: PreviewImage, deltaDeg: -90 | 90) => {
    setTransformingImageId(img.id);
    setUploadError(null);
    try {
      const result = await transformImageForAi(img.previewUrl, img.file.name, {
        rotationDeg: deltaDeg,
        enhanceContrast: false,
      });
      replaceImageWithResult(img.id, {
        ...result,
        contrastEnhanced: img.contrastEnhanced,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '旋轉圖片失敗。');
    } finally {
      setTransformingImageId(null);
    }
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleRunAiStream = async (mode: 'combined' | 'regrade') => {
    setUploadError(null);
    setSaveMessage(null);
    setLastRunMode(mode);

    const shouldRunCombined = mode === 'combined' && images.length > 0 && !answerDirtyAfterGrade;

    if (!shouldRunCombined && !originalAnswer.trim()) {
      setUploadError('請先拍照／上傳考卷照片，或在下方輸入您的英文作答句子。');
      return;
    }

    if (authMode !== 'firebase') {
      setUploadError(
        '線上 AI 影像辨識與串流批改需使用 Google 帳號登入以保護 API 金鑰。您目前為本機試用模式，可改用「Gemini 手動匯入」或前往學習模組。'
      );
      return;
    }

    setIsAiRunning(true);
    setStreamingRaw('');
    setStreamedChars(0);
    setAiStageText(
      shouldRunCombined
        ? '霓虹光束掃描手寫筆記並壓縮傳輸中...'
        : '正在重新批改修正後的句子並計算學測參考分數...'
    );

    try {
      const streamCallbacks = {
        onStage: (stage: string) => {
          if (stage === 'scanning') {
            setAiStageText('AI 正在同步辨識手寫筆跡與批改錯誤...');
          } else if (stage === 'grading') {
            setAiStageText('AI 正在即時分析文法與計算參考分數...');
          }
        },
        onChunk: (_delta: string, accumulated: string) => {
          setStreamingRaw(accumulated);
          setStreamedChars(accumulated.length);
          setAiStageText(
            shouldRunCombined
              ? '即時串流輸出辨識結果與學測批改中...'
              : '即時串流輸出批改分析中...'
          );
        },
      };

      const res = shouldRunCombined
        ? await requestOcrAndGradeStream(
            {
              images: images.map((i) => ({
                mimeType: i.mimeType,
                base64Data: i.base64Data,
                role: i.role,
              })),
              question_text: questionText.trim() || undefined,
              teacher_reference: teacherRef.trim() || undefined,
            },
            streamCallbacks
          )
        : await requestGradeTranslationStream(
            {
              question_text: questionText,
              original_answer: originalAnswer,
              teacher_reference: teacherRef,
              ocr_confidence: ocrConfidence,
            },
            streamCallbacks
          );

      if (res.question_text && (!questionText.trim() || shouldRunCombined)) {
        setQuestionText(res.question_text);
      }
      if (res.original_answer && shouldRunCombined) {
        setOriginalAnswer(res.original_answer);
      }
      if (res.teacher_reference && !teacherRef.trim()) {
        setTeacherRef(res.teacher_reference);
      }
      setOcrConfidence(typeof res.ocr_confidence === 'number' ? res.ocr_confidence : 1);
      setLowConfidenceTokens(Array.isArray(res.low_confidence_tokens) ? res.low_confidence_tokens : []);
      setGradedResult(res);
      setAnswerDirtyAfterGrade(false);
      setEditingTokenIndex(null);

      if (res.unreadable && res.unreadable_reason_zh) {
        setUploadError(`部分字跡較模糊：${res.unreadable_reason_zh}（可點擊下方手寫單字修改後重算分數）`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'AI 串流辨識與批改失敗，請稍後重試。');
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleApplyTokenEdit = (idx: number) => {
    const nextVal = editingTokenValue.trim();
    const updatedTokens = [...answerTokens];
    if (!nextVal) {
      updatedTokens.splice(idx, 1);
    } else {
      updatedTokens[idx] = nextVal;
    }
    const nextSentence = updatedTokens.join(' ');
    setOriginalAnswer(nextSentence);
    setEditingTokenIndex(null);
    setAnswerDirtyAfterGrade(true);
  };

  const handleSaveGraded = async () => {
    if (!gradedResult) return;
    setUploadError(null);
    let storagePath = '';
    try {
      if (authMode === 'firebase' && images.length > 0) {
        const uploaded = await uploadImageToFirebaseStorage(activeUserId, images[0].file);
        storagePath = uploaded.storagePath;
      }
      const saved = await saveCorrectionResult({
        payload: gradedResult,
        sourceType: 'exam_translation',
        teacherReference: teacherRef,
        imageStoragePath: storagePath,
      });
      if (saved.duplicate) {
        setSaveMessage('偵測到相同題目與原始作答已存在，未重複寫入。');
      } else {
        setSaveMessage(`已儲存至錯題資料庫！共建立 ${saved.mistakeCount} 個獨立錯誤知識點並納入複習排程。`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '儲存失敗，請確認網路與登入狀態。');
    }
  };

  // --- Cool English Handlers ---
  const handleParseCoolEnglishAi = async () => {
    setCeError(null);
    setCeSaveMsg(null);
    if (authMode !== 'firebase') {
      setCeError('AI 截圖自動解析需使用 Google 帳號登入。若無截圖，請直接點選「預覽文字匯入」。');
      return;
    }
    if (!ceOriginalEssay.trim() && ceImages.length === 0) {
      setCeError('請上傳 Cool English 批改截圖，或貼上作文原文。');
      return;
    }
    setCeLoading(true);
    setCePreview(null);
    try {
      const parsed = await requestParseCoolEnglish({
        title: ceTitle,
        original_essay: ceOriginalEssay,
        raw_feedback: ceRawFeedback,
        corrected_essay: ceCorrectedEssay,
        images: ceImages.map((i) => ({
          mimeType: i.mimeType,
          base64Data: i.base64Data,
          role: 'cool_english',
        })),
      });
      const validated = validateCoolEnglishPayload(parsed);
      if (!validated.valid || !validated.data) {
        setCeError(
          `Gemini AI 解析後缺少有效作文內容（${validated.errors.join('；')}）。請確認截圖包含清晰英文作文與批改內容，或貼上「原始英文作文」後重試。`
        );
        return;
      }
      setCePreview(validated.data);
    } catch (err) {
      setCeError(err instanceof Error ? err.message : 'Cool English 解析失敗，請重試。');
    } finally {
      setCeLoading(false);
    }
  };

  const handlePreviewCoolEnglishLocal = () => {
    setCeError(null);
    setCeSaveMsg(null);
    if (!ceOriginalEssay.trim()) {
      setCeError('請先貼上您的英文作文原文。');
      return;
    }
    const origSentences = ceOriginalEssay
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const corrSentences = (ceCorrectedEssay || ceOriginalEssay)
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const extractedErrors: CoolEnglishParsedPayload['errors'] = [];
    const maxLen = Math.min(origSentences.length, corrSentences.length);
    for (let i = 0; i < maxLen; i++) {
      if (origSentences[i] !== corrSentences[i]) {
        extractedErrors.push({
          error_id: `ce_${i + 1}`,
          original_sentence: origSentences[i],
          corrected_sentence: corrSentences[i],
          original_segment: origSentences[i],
          corrected_segment: corrSentences[i],
          error_category: 'Grammar Error',
          explanation_zh: ceRawFeedback.trim()
            ? `依 Cool English 批改建議調整：${ceRawFeedback.trim().slice(0, 180)}`
            : '修正句子文法、用字或句構使其更自然正確。',
          grammar_rule: '比對原文與修正後版本，檢視詞彙搭配、時態與冠詞用法。',
          learning_tip: '將修改後的句子大聲朗讀兩遍並用於新句型造句。',
          examples: [],
        });
      }
    }

    const validated = validateCoolEnglishPayload({
      title: ceTitle.trim() || 'Cool English 作文批改紀錄',
      original_essay: ceOriginalEssay,
      raw_feedback: ceRawFeedback,
      corrected_essay: ceCorrectedEssay || ceOriginalEssay,
      comments: ceRawFeedback,
      score_summary: ceScoreSummary,
      rubric_dimensions: [],
      errors: extractedErrors,
    });

    if (!validated.valid || !validated.data) {
      setCeError(validated.errors.join('；'));
      return;
    }
    setCePreview(validated.data);
  };

  const handleSaveCoolEnglish = async () => {
    if (!cePreview || !cePreview.original_essay?.trim()) {
      setCeError('目前沒有可儲存的有效作文解析內容，請先貼上原文或重新解析截圖。');
      return;
    }
    setCeError(null);
    try {
      const res = await saveCoolEnglishEssay({
        payload: cePreview,
        sourceType: 'cool_english_essay',
      });
      if (res.duplicate) {
        setCeSaveMsg('這篇 Cool English 作文已經匯入過，系統已略過重複儲存。');
      } else {
        setCeSaveMsg(
          `Cool English 作文已儲存！保留原文並建立 ${res.mistakeCount} 個統一錯誤資料庫知識點。`
        );
      }
    } catch (err) {
      setCeError(err instanceof Error ? err.message : '儲存作文紀錄失敗。');
    }
  };

  // --- Gemini JSON Import Handlers ---
  const handleCopyPrompt = async (type: 'json' | 'photo') => {
    const text = type === 'json' ? GEMINI_JSON_PROMPT : GEMINI_APP_PHOTO_PROMPT;
    await navigator.clipboard.writeText(text);
    setCopiedPrompt(type);
    setTimeout(() => setCopiedPrompt(null), 2000);
  };

  const handleParseGeminiJson = () => {
    setGeminiParseError(null);
    setGeminiSaveMsg(null);
    setGeminiDuplicateHint(null);
    const extracted = extractJsonFromText(geminiRawInput);
    if (extracted.error || !extracted.parsed) {
      setGeminiParseError(extracted.error || '無法解析 JSON');
      setGeminiPreview(null);
      return;
    }
    const validated = validateStructuredCorrection(extracted.parsed);
    if (!validated.valid || !validated.data) {
      setGeminiParseError(validated.errors.join('；'));
      setGeminiPreview(null);
      return;
    }
    setGeminiPreview(validated.data);
  };

  const handleConfirmGeminiImport = async () => {
    if (!geminiPreview) return;
    setGeminiParseError(null);
    try {
      const res = await saveCorrectionResult({
        payload: geminiPreview,
        sourceType: 'gemini_import',
      });
      if (res.duplicate) {
        setGeminiDuplicateHint('偵測到重複題目與作答，已防止重複匯入。');
      } else {
        setGeminiSaveMsg(
          `匯入成功！已建立 ${res.mistakeCount} 個錯誤知識點並同步加入間隔複習排程。`
        );
        setGeminiPreview(null);
        setGeminiRawInput('');
      }
    } catch (err) {
      setGeminiParseError(err instanceof Error ? err.message : '匯入儲存失敗。');
    }
  };

  const primaryCtaLabel = answerDirtyAfterGrade
    ? '單字已修正 — 重算分數與重新批改'
    : images.length > 0
      ? '一鍵辨識並執行 AI 學測批改與錯誤分析'
      : '執行 AI 學測批改與錯誤分析';

  return (
    <div className="space-y-6 pb-20 md:pb-0">
      <div className="space-y-1">
        <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold tracking-tight">
          AI 批改與匯入中心
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          支援一鍵拍照辨識與串流批改、Cool English 作文批改匯入，以及 Gemini 結構化 JSON 匯入
        </p>
      </div>

      {/* Mode Switch Tabs — Horizontal Scroll without wrapping on Mobile */}
      <div
        role="tablist"
        aria-label="批改與匯入方式"
        className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 p-1.5 rounded-2xl bg-[var(--secondary)]/60 border border-[var(--border)] w-full sm:w-fit"
      >
        {[
          { id: 'upload' as CorrectionTab, label: '手寫翻譯拍照批改', icon: Upload },
          { id: 'cool-english' as CorrectionTab, label: 'Cool English 作文匯入', icon: FileText },
          { id: 'gemini-import' as CorrectionTab, label: 'Gemini 手動匯入', icon: FileJson },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Hidden inputs triggered by dropzone or mobile sticky thumb bar */}
      <input
        ref={albumInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        multiple
        className="sr-only"
        onChange={(e) => {
          void handleSelectImages(e.target.files, 'translation');
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          void handleSelectImages(e.target.files, 'translation');
          e.target.value = '';
        }}
      />

      {/* TAB 1: Direct Upload & One-Click Streaming OCR + Grading */}
      {tab === 'upload' && (
        <div className="space-y-6">
          {/* Upload, Rotate, Crop & Neon Scan Zone */}
          <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">1. 拍照／上傳翻譯考卷（自動壓縮與增強對比）</h2>
                <p className="text-xs text-[var(--muted-foreground)]">
                  上傳後自動將長邊縮放至 1024px 以內 JPEG（品質 0.8）並提高手寫對比度，支援一鍵 90° 轉正與框選裁切。
                </p>
              </div>
              {serverHealth && !serverHealth.geminiConfigured && (
                <span className="text-xs text-[var(--destructive)]">
                  尚未偵測到伺服器 GEMINI_API_KEY
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[76px] border-2 border-dashed border-[var(--border)] hover:border-[var(--foreground)]/40 rounded-2xl p-4 text-center cursor-pointer transition-colors bg-[var(--background)]/50 flex flex-col items-center justify-center gap-1.5"
              >
                <Camera className="w-6 h-6 text-[var(--foreground)]" />
                <span className="text-sm font-medium">立即拍照辨識（開啟相機）</span>
                <span className="text-[11px] text-[var(--muted-foreground)]">適合考卷與手寫筆記實拍</span>
              </button>

              <button
                type="button"
                onClick={() => albumInputRef.current?.click()}
                className="min-h-[76px] border-2 border-dashed border-[var(--border)] hover:border-[var(--foreground)]/40 rounded-2xl p-4 text-center cursor-pointer transition-colors bg-[var(--background)]/50 flex flex-col items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-6 h-6 text-[var(--muted-foreground)]" />
                <span className="text-sm font-medium">從手機相簿／檔案選擇（最多 4 張）</span>
                <span className="text-[11px] text-[var(--muted-foreground)]">自動轉 JPEG 1024px 加速辨識</span>
              </button>
            </div>

            {compressing && (
              <div className="p-3 rounded-xl bg-[var(--secondary)]/60 text-xs flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>正在等比例壓縮圖片至 1024px 以內並增強手寫筆跡對比度...</span>
              </div>
            )}

            {/* Preview Cards with Neon Scanning Laser Beam + Quick Rotate + Crop */}
            {images.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-2">
                {images.map((img, idx) => {
                  const isBusy = transformingImageId === img.id;
                  return (
                    <div
                      key={img.id}
                      data-preview-card="true"
                      className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-3"
                    >
                      <div className="relative rounded-lg overflow-hidden bg-black/5">
                        <img
                          src={img.previewUrl}
                          alt={`上傳照片 ${idx + 1}`}
                          className="w-full h-48 sm:h-52 object-contain"
                        />

                        {/* Neon Scanning Beam Overlay during AI Streaming */}
                        {isAiRunning && (
                          <div
                            className="absolute inset-0 bg-slate-950/35 backdrop-blur-[1px] flex flex-col justify-end p-2.5 pointer-events-none"
                            aria-live="polite"
                          >
                            <div className="neon-scan-beam" />
                            <div className="relative z-10 rounded-lg bg-black/75 border border-cyan-400/40 px-2.5 py-1.5 text-[11px] text-cyan-100 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-medium truncate">
                                  <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0 animate-pulse" />
                                  {aiStageText}
                                </span>
                                {streamedChars > 0 && (
                                  <span className="font-mono-data text-emerald-300 shrink-0">
                                    {streamedChars} 字元
                                  </span>
                                )}
                              </div>
                              <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-purple-400 transition-all duration-300"
                                  style={{
                                    width: `${Math.min(95, 18 + Math.round(streamedChars / 12))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {isBusy && (
                          <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white text-xs gap-2">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>處理影像中...</span>
                          </div>
                        )}
                      </div>

                      {/* Image specs badge */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[var(--muted-foreground)] font-mono-data">
                        <span>
                          {img.width}×{img.height}px · {img.sizeKB} KB · JPEG
                        </span>
                        {img.contrastEnhanced && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)]">
                            高對比已最佳化
                          </span>
                        )}
                      </div>

                      {/* Quick 1-click Rotate 90° CCW/CW & Crop */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleQuickRotate(img, -90)}
                          disabled={isBusy || isAiRunning}
                          className="min-h-[42px] px-2 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>左轉90°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickRotate(img, 90)}
                          disabled={isBusy || isAiRunning}
                          className="min-h-[42px] px-2 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCw className="w-3.5 h-3.5 shrink-0" />
                          <span>右轉90°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCropTarget(img)}
                          disabled={isBusy || isAiRunning}
                          className="min-h-[42px] px-2 py-1.5 rounded-lg bg-[var(--secondary)] text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Crop className="w-3.5 h-3.5 shrink-0" />
                          <span>框選裁切</span>
                        </button>
                      </div>

                      {/* Role select & delete */}
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={img.role}
                          aria-label={`照片 ${idx + 1} 類型`}
                          onChange={(e) =>
                            setImages((prev) =>
                              prev.map((item) =>
                                item.id === img.id
                                  ? { ...item, role: e.target.value as PreviewImage['role'] }
                                  : item
                              )
                            )
                          }
                          className="flex-1 min-h-[44px] px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs"
                        >
                          <option value="answer">手寫英文答案照片</option>
                          <option value="question">中文題目照片</option>
                          <option value="reference">老師參考答案照片</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(img.id)}
                          aria-label={`移除照片 ${idx + 1}`}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--destructive)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Primary One-Click Rainbow CTA (merged OCR + Grade streaming) */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleRunAiStream(images.length > 0 && !answerDirtyAfterGrade ? 'combined' : 'regrade')}
                disabled={isAiRunning || compressing || (images.length === 0 && !originalAnswer.trim())}
                className="rainbow-btn min-h-[48px] w-full sm:w-auto px-6 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isAiRunning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{isAiRunning ? aiStageText : primaryCtaLabel}</span>
              </button>
            </div>
          </section>

          {/* Live Typewriter Streaming Output Card */}
          {(isAiRunning || (streamingRaw && !gradedResult)) && (
            <section
              className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 shadow-xs space-y-3"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--destructive)]" />
                  <span>AI 串流即時顯示中（打字機逐字輸出）</span>
                </div>
                <span className="font-mono-data text-xs text-[var(--muted-foreground)]">
                  {aiStageText} · {streamedChars} chars
                </span>
              </div>

              <div className="space-y-2.5 text-sm">
                {streamingPreview?.question_text && (
                  <div className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)]">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">辨識中文題目</div>
                    <div>
                      {streamingPreview.question_text}
                      {!streamingPreview.original_answer && <span className="typewriter-caret" />}
                    </div>
                  </div>
                )}

                {streamingPreview?.original_answer && (
                  <div className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] font-mono-data">
                    <div className="text-[11px] font-sans text-[var(--muted-foreground)] mb-0.5">
                      手寫英文原文
                    </div>
                    <div>
                      {streamingPreview.original_answer}
                      {!streamingPreview.basic_correction && <span className="typewriter-caret" />}
                    </div>
                  </div>
                )}

                {streamingPreview?.basic_correction && (
                  <div
                    className="p-3 rounded-xl font-mono-data"
                    style={{
                      backgroundColor: 'var(--diff-correct-bg)',
                      color: 'var(--diff-correct-fg)',
                      border: '1px solid var(--diff-correct-border)',
                    }}
                  >
                    <div className="text-[11px] font-sans mb-0.5 opacity-85">學測基礎標準訂正</div>
                    <div>
                      {streamingPreview.basic_correction}
                      {!streamingPreview.overall_feedback && <span className="typewriter-caret" />}
                    </div>
                  </div>
                )}

                {streamingPreview?.overall_feedback && (
                  <div className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs sm:text-sm">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">整體重點評語</div>
                    <div>
                      {streamingPreview.overall_feedback}
                      <span className="typewriter-caret" />
                    </div>
                  </div>
                )}

                {!streamingPreview?.question_text &&
                  !streamingPreview?.original_answer &&
                  !streamingPreview?.basic_correction && (
                    <div className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs font-mono-data text-[var(--muted-foreground)]">
                      等待 Gemini 串流首字回傳中
                      <span className="typewriter-caret" />
                    </div>
                  )}
              </div>
            </section>
          )}

          {/* Click-to-Edit Recognized Handwritten Text Block + Manual Inputs */}
          <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">2. 手寫辨識文字（可點擊單字微調並重算分數）</h2>
              {answerDirtyAfterGrade && (
                <span className="text-xs font-medium text-[var(--destructive)]">
                  偵測到作答文字已修改，可點擊下方按鈕重算分數
                </span>
              )}
            </div>

            {lowConfidenceTokens.length > 0 && (
              <div
                className="p-3.5 rounded-xl space-y-1.5 text-xs sm:text-sm"
                style={{
                  backgroundColor: 'var(--diff-grammar-bg)',
                  color: 'var(--diff-grammar-fg)',
                  border: '1px solid var(--diff-grammar-border)',
                }}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  低信心度手寫字詞（信心度 {(ocrConfidence * 100).toFixed(0)}%，請點擊下方單字確認修正）
                </div>
                <div className="font-mono-data">
                  待確認字詞：{lowConfidenceTokens.join('、')}
                </div>
              </div>
            )}

            {/* Clickable Word Chips for Quick OCR Correction */}
            {answerTokens.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2">
                <div className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>點擊任一辨識出的英文單字即可原地修正拼字：</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {answerTokens.map((tok, idx) => {
                    const cleanTok = tok.replace(/[.,!?;:"'()]/g, '').toLowerCase();
                    const isLowConf = lowConfidenceSet.has(cleanTok) || tok.includes('[?]');
                    const isEditingThis = editingTokenIndex === idx;

                    if (isEditingThis) {
                      return (
                        <div key={idx} className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={editingTokenValue}
                            onChange={(e) => setEditingTokenValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleApplyTokenEdit(idx);
                              } else if (e.key === 'Escape') {
                                setEditingTokenIndex(null);
                              }
                            }}
                            aria-label="修改辨識單字"
                            className="w-32 min-h-[40px] px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--primary)] text-sm font-mono-data"
                          />
                          <button
                            type="button"
                            onClick={() => handleApplyTokenEdit(idx)}
                            className="min-h-[40px] min-w-[40px] px-2 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-medium cursor-pointer"
                          >
                            確定
                          </button>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={`${idx}_${tok}`}
                        type="button"
                        onClick={() => {
                          setEditingTokenIndex(idx);
                          setEditingTokenValue(tok);
                        }}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-sm font-mono-data cursor-pointer transition-colors ${
                          isLowConf
                            ? 'border-[var(--diff-grammar-border)] bg-[var(--diff-grammar-bg)] text-[var(--diff-grammar-fg)] font-semibold'
                            : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]'
                        }`}
                      >
                        {tok}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  中文題目
                </label>
                <textarea
                  rows={2}
                  value={questionText}
                  onChange={(e) => {
                    setQuestionText(e.target.value);
                    if (gradedResult) setAnswerDirtyAfterGrade(true);
                  }}
                  placeholder="拍照後會自動辨識，或手動輸入中文題目..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  您的原始英文答案（完整保存作為錯題對照）
                </label>
                <textarea
                  rows={3}
                  value={originalAnswer}
                  onChange={(e) => {
                    setOriginalAnswer(e.target.value);
                    if (gradedResult) setAnswerDirtyAfterGrade(true);
                  }}
                  placeholder="拍照後自動辨識填入，或手動輸入手寫英文原句..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  老師參考答案（選填）
                </label>
                <input
                  type="text"
                  value={teacherRef}
                  onChange={(e) => setTeacherRef(e.target.value)}
                  placeholder="若有學校老師或補習班參考解答可填寫於此"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>

            {uploadError && (
              <div className="p-3.5 rounded-xl text-xs leading-relaxed border border-[var(--diff-error-border)] bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)] flex items-center justify-between gap-3">
                <span>{uploadError}</span>
                {lastRunMode && (
                  <button
                    type="button"
                    onClick={() => void handleRunAiStream(lastRunMode)}
                    className="shrink-0 min-h-[40px] px-2.5 inline-flex items-center gap-1 underline font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    重試
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleRunAiStream(answerDirtyAfterGrade || images.length === 0 ? 'regrade' : 'combined')}
              disabled={isAiRunning || (!originalAnswer.trim() && images.length === 0)}
              className="rainbow-btn min-h-[48px] w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isAiRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {answerDirtyAfterGrade
                  ? '套用修改並重算分數與重新批改'
                  : '執行 AI 學測批改與錯誤分析'}
              </span>
            </button>
          </section>

          {/* Graded Result Display */}
          {gradedResult && (
            <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div>
                  <h2 className="text-lg font-semibold">3. AI 批改與逐字訂正結果</h2>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {SCORE_PRACTICE_DISCLAIMER}
                  </p>
                </div>
                {gradedResult.grading.estimated_score !== null && (
                  <div className="font-mono-data text-lg font-semibold">
                    參考分數：{gradedResult.grading.estimated_score}
                    {gradedResult.grading.max_score ? ` / ${gradedResult.grading.max_score}` : ''}
                  </div>
                )}
              </div>

              <SentenceDiffView
                originalText={gradedResult.original_answer}
                correctedText={gradedResult.basic_correction}
                advancedText={gradedResult.advanced_correction}
                explanationZh={gradedResult.overall_feedback}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
                <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1.5">
                  <div className="font-semibold">評分理由與失分分析</div>
                  <ul className="list-disc pl-4 space-y-1 text-[var(--muted-foreground)]">
                    {(gradedResult.grading?.reasoning ?? []).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                    {(gradedResult.grading?.deduction_reasons ?? []).map((r, i) => (
                      <li key={`d_${i}`}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-1.5">
                  <div className="font-semibold">優先改善建議</div>
                  <ul className="list-disc pl-4 space-y-1 text-[var(--muted-foreground)]">
                    {(gradedResult.grading?.priority_improvements ?? []).map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {(gradedResult.errors?.length ?? 0) > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold">
                    擷取錯誤知識點（共 {gradedResult.errors?.length ?? 0} 項）
                  </h3>
                  {(gradedResult.errors ?? []).map((errItem) => (
                    <div
                      key={errItem.error_id}
                      className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2 text-sm"
                    >
                      <div className="text-xs text-[var(--muted-foreground)]">
                        {ERROR_CATEGORY_LABELS_ZH[errItem.error_category] ?? errItem.error_category}
                        {errItem.sub_category ? ` · ${errItem.sub_category}` : ''}
                      </div>
                      <SentenceDiffView
                        originalText={errItem.original_segment}
                        correctedText={errItem.corrected_segment}
                        grammarRule={errItem.grammar_rule}
                        explanationZh={errItem.explanation_zh}
                        learningTip={errItem.learning_tip}
                        compact
                      />
                    </div>
                  ))}
                </div>
              )}

              {saveMessage && (
                <div
                  className="p-3.5 rounded-xl text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--diff-correct-bg)',
                    color: 'var(--diff-correct-fg)',
                    border: '1px solid var(--diff-correct-border)',
                  }}
                >
                  {saveMessage}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleSaveGraded()}
                className="min-h-[48px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>確認並儲存至錯題資料庫</span>
              </button>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: Cool English Essay Import */}
      {tab === 'cool-english' && (
        <div className="space-y-6">
          <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Cool English 作文批改匯入</h2>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                安全匯入設計：不需要提供 Google 密碼或登入 Cookie。請上傳 Cool English 批改截圖（自動壓縮至 1024px JPEG 加速解析），或直接貼上作文原文、批改評語與修正後版本。
              </p>
            </div>

            <label className="block border-2 border-dashed border-[var(--border)] rounded-2xl p-5 text-center cursor-pointer bg-[var(--background)]/50">
              <input
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={(e) => {
                  void handleSelectImages(e.target.files, 'cool_english');
                  e.target.value = '';
                }}
              />
              <ImagePlus className="w-6 h-6 mx-auto text-[var(--muted-foreground)]" />
              <div className="mt-1.5 text-sm font-medium">上傳 Cool English 批改截圖（選填，最多 4 張）</div>
            </label>

            {ceImages.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {ceImages.map((img, i) => (
                  <div key={img.id} className="relative w-32 h-24 rounded-xl overflow-hidden border border-[var(--border)]">
                    <img src={img.previewUrl} alt={`Cool English 截圖 ${i + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(img.previewUrl);
                        setCeImages((p) => p.filter((_, idx) => idx !== i));
                      }}
                      aria-label={`移除截圖 ${i + 1}`}
                      className="absolute top-1 right-1 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md bg-black/65 text-white cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  作文題目 / 標題
                </label>
                <input
                  type="text"
                  value={ceTitle}
                  onChange={(e) => setCeTitle(e.target.value)}
                  placeholder="例如：114 學測模擬作文 — AI 與學習習慣"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  Cool English 評分摘要（選填）
                </label>
                <input
                  type="text"
                  value={ceScoreSummary}
                  onChange={(e) => setCeScoreSummary(e.target.value)}
                  placeholder="例如：總分 16/20（內容 4 / 組織 4 / 文法 4 / 字彙 4）"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                英文作文原文（完整保留不覆蓋）
              </label>
              <textarea
                rows={4}
                value={ceOriginalEssay}
                onChange={(e) => setCeOriginalEssay(e.target.value)}
                placeholder="貼上您在 Cool English 提交的原始英文作文..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  Cool English 修正後版本（選填）
                </label>
                <textarea
                  rows={4}
                  value={ceCorrectedEssay}
                  onChange={(e) => setCeCorrectedEssay(e.target.value)}
                  placeholder="貼上 Cool English 提供的修訂後文章..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm font-mono-data"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--muted-foreground)] mb-1">
                  AI 批改評語與建議（選填）
                </label>
                <textarea
                  rows={4}
                  value={ceRawFeedback}
                  onChange={(e) => setCeRawFeedback(e.target.value)}
                  placeholder="貼上 Cool English 的文字評語或錯誤提醒..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-sm"
                />
              </div>
            </div>

            {ceError && (
              <div className="p-3.5 rounded-xl text-xs border border-[var(--diff-error-border)] bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)]">
                {ceError}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handlePreviewCoolEnglishLocal}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
              >
                預覽對照並自動擷取錯誤
              </button>
              <button
                type="button"
                onClick={() => void handleParseCoolEnglishAi()}
                disabled={ceLoading}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--secondary)] text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {ceLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>使用 Gemini AI 解析截圖 / 深度擷取</span>
              </button>
            </div>
          </section>

          {cePreview && (
            <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <div>
                  <h3 className="text-base font-semibold">匯入前人工確認：{cePreview.title}</h3>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    資料來源標記：Cool English Essay · 共擷取 {cePreview.errors?.length ?? 0} 處差異錯誤
                  </p>
                </div>
                {cePreview.score_summary && (
                  <span className="font-mono-data text-xs font-medium">
                    {cePreview.score_summary}
                  </span>
                )}
              </div>

              <SentenceDiffView
                originalText={cePreview.original_essay}
                correctedText={cePreview.corrected_essay}
                explanationZh={cePreview.comments || '已保留原文與修訂後版本進行逐字對照。'}
              />

              {ceSaveMsg && (
                <div
                  className="p-3.5 rounded-xl text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--diff-correct-bg)',
                    color: 'var(--diff-correct-fg)',
                    border: '1px solid var(--diff-correct-border)',
                  }}
                >
                  {ceSaveMsg}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleSaveCoolEnglish()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>確認儲存至統一錯誤資料庫</span>
              </button>
            </section>
          )}
        </div>
      )}

      {/* TAB 3: Gemini Manual JSON Import */}
      {tab === 'gemini-import' && (
        <div className="space-y-6">
          <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Gemini 手動匯入（免 API 配額、支援 Gemini App 照片）</h2>
              <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                若您在 Gemini App 上傳手寫照片批改（Gemini App 無法自動同步對話），可一鍵複製下方指令，再把 Gemini 回覆的 JSON 貼回這裡自動驗證匯入。
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">指令 A：Gemini JSON 批改專用指令</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt('json')}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[var(--secondary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedPrompt === 'json' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPrompt === 'json' ? '已複製' : '複製指令'}
                  </button>
                </div>
                <pre className="text-xs font-mono-data text-[var(--muted-foreground)] whitespace-pre-wrap max-h-36 overflow-y-auto">
                  {GEMINI_JSON_PROMPT}
                </pre>
              </div>

              <div className="p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">指令 B：Gemini App 手寫照片專用提示詞</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt('photo')}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[var(--secondary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedPrompt === 'photo' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedPrompt === 'photo' ? '已複製' : '複製提示詞'}
                  </button>
                </div>
                <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                  {GEMINI_APP_PHOTO_PROMPT}
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="gemini-json-textarea"
                className="block text-xs font-medium text-[var(--muted-foreground)] mb-1.5"
              >
                貼上 Gemini 回覆文字或 JSON
              </label>
              <textarea
                id="gemini-json-textarea"
                rows={7}
                value={geminiRawInput}
                onChange={(e) => setGeminiRawInput(e.target.value)}
                placeholder='將 Gemini 回覆的 JSON（含 ```json ... ``` 亦可）貼到此處...'
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs sm:text-sm font-mono-data"
              />
            </div>

            {geminiParseError && (
              <div className="p-3.5 rounded-xl text-xs border border-[var(--diff-error-border)] bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)]">
                {geminiParseError}
              </div>
            )}

            <button
              type="button"
              onClick={handleParseGeminiJson}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium cursor-pointer"
            >
              檢查 JSON 格式並預覽匯入
            </button>
          </section>

          {geminiPreview && (
            <section className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">匯入前預覽（已驗證 Schema）</h3>
                <span className="text-xs text-[var(--muted-foreground)]">
                  辨識出 {geminiPreview.errors?.length ?? 0} 個錯誤項目
                </span>
              </div>

              <div className="text-sm font-medium">中文題目：{geminiPreview.question_text}</div>

              <SentenceDiffView
                originalText={geminiPreview.original_answer}
                correctedText={geminiPreview.basic_correction}
                advancedText={geminiPreview.advanced_correction}
                explanationZh={geminiPreview.overall_feedback}
              />

              {geminiDuplicateHint && (
                <div
                  className="p-3.5 rounded-xl text-xs"
                  style={{
                    backgroundColor: 'var(--diff-grammar-bg)',
                    color: 'var(--diff-grammar-fg)',
                    border: '1px solid var(--diff-grammar-border)',
                  }}
                >
                  {geminiDuplicateHint}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleConfirmGeminiImport()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>確認匯入並存入資料庫</span>
              </button>
            </section>
          )}

          {geminiSaveMsg && (
            <div
              className="p-4 rounded-xl text-sm font-medium"
              style={{
                backgroundColor: 'var(--diff-correct-bg)',
                color: 'var(--diff-correct-fg)',
                border: '1px solid var(--diff-correct-border)',
              }}
            >
              {geminiSaveMsg}
            </div>
          )}
        </div>
      )}

      {/* One-Handed Mobile Thumb-Zone Sticky Action Bar (Upload Tab) */}
      {tab === 'upload' && (
        <div
          data-mobile-sticky-bar="true"
          className="md:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 bg-[var(--sidebar)]/95 backdrop-blur-md border-t border-[var(--sidebar-border)] px-3 py-2 flex items-center gap-2 shadow-lg"
        >
          <button
            type="button"
            onClick={() => albumInputRef.current?.click()}
            disabled={compressing || isAiRunning}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--card)] border border-[var(--border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
            <span>拍照／上傳辨識</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (images.length === 0 && !originalAnswer.trim()) {
                cameraInputRef.current?.click();
                return;
              }
              void handleRunAiStream(
                images.length > 0 && !answerDirtyAfterGrade ? 'combined' : 'regrade'
              );
            }}
            disabled={isAiRunning || compressing}
            className="rainbow-btn min-h-[44px] flex-1 px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {isAiRunning ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">
              {isAiRunning
                ? 'AI 串流批改中...'
                : answerDirtyAfterGrade
                  ? '重算分數並批改'
                  : images.length > 0 || originalAnswer.trim()
                    ? '一鍵 AI 批改分析'
                    : '直接拍攝考卷'}
            </span>
          </button>
        </div>
      )}

      {/* Crop & Rotate Modal */}
      {cropTarget && (
        <ImageCropRotateModal
          imageSrc={cropTarget.previewUrl}
          fileName={cropTarget.file.name}
          initialContrast={cropTarget.contrastEnhanced}
          onCancel={() => setCropTarget(null)}
          onApply={(result) => {
            replaceImageWithResult(cropTarget.id, result);
            setCropTarget(null);
          }}
        />
      )}
    </div>
  );
};
