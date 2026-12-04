import { SentencePatternTemplate } from '../types/domain';

export const GSAT_PATTERN_LIBRARY: SentencePatternTemplate[] = [
  {
    pattern_id: 'pat_not_only_but_also_inversion',
    pattern_name: 'Not only + 助動詞倒裝 ..., but (also) ...',
    formula: 'Not only + Aux/Be + S + V, but S + (also) + V',
    explanation_zh:
      '將否定副詞片語 Not only 置於句首以強調「不僅如此，而且…」，前半句須比照疑問句語序倒裝，後半句維持正常主詞＋動詞語序。',
    usage_scenarios: [
      '學測作文論說文提出雙重優點或影響（如科技、環保、教育議題）',
      '學測中譯英需要強調「不但…而且…」的因果或遞進關係',
    ],
    basic_example: {
      english: 'Regular exercise not only improves physical health, but also reduces stress.',
      chinese: '規律運動不僅能改善身體健康，還能減輕壓力。',
    },
    advanced_example: {
      english:
        'Not only does regular exercise enhance cardiovascular health, but it also alleviates academic stress.',
      chinese: '規律運動不僅能促進心血管健康，也能舒緩學業壓力。',
    },
    common_mistakes: [
      '把 Not only 放句首後忘記把助動詞 does / did / can 移到主詞前面。',
      '助動詞移至句首後，後面主要動詞忘記恢復原形（例如誤寫 Not only does he studies...）。',
      '受中文「不但…而且…」影響，誤把連接詞寫成 because 或 and 取代 but also。',
    ],
    similar_patterns: [
      {
        pattern: 'S + V + not only A but also B',
        difference_zh: '不置於句首時無須倒裝，結構較平實；句首倒裝則能顯著提升作文修辭層次。',
      },
      {
        pattern: 'Apart from A, B also ...',
        difference_zh: 'Apart from 後接名詞或動名詞，著重「除了…之外還有」，語氣較冷靜客觀。',
      },
    ],
    target_error_categories: ['Sentence Structure', 'Subject-Verb Agreement', 'Tense Error'],
    exercises: [
      {
        mode: 'zh_to_en',
        prompt_zh: '社群媒體不僅改變了青少年溝通的方式，也影響了他們的專注力。',
        context_hint: '請使用 Not only 放句首的倒裝句型，注意時態一致性。',
        reference_answer:
          'Not only has social media changed the way teenagers communicate, but it also affects their attention span.',
      },
      {
        mode: 'situational',
        prompt_zh: '【情境造句】你在英文作文中討論學校推廣「無塑午餐日」，請用此句型說明該政策對環境與學生意識的雙重益處。',
        context_hint: '請勿照抄運動例句，須完全使用環保與校園飲食的新語境。',
        reference_answer:
          'Not only does the plastic-free lunch program cut down on campus waste, but it also raises students’ environmental awareness.',
      },
      {
        mode: 'rewrite',
        prompt_zh: '請將原句改寫為 Not only 句首倒裝句：Public libraries provide free books and offer quiet study spaces for residents.',
        context_hint: '注意一般動詞 provide 置於倒裝句首需補出助動詞 do。',
        reference_answer:
          'Not only do public libraries provide free books, but they also offer quiet study spaces for residents.',
      },
      {
        mode: 'advanced_apply',
        prompt_zh: '請以「偏鄉雙語數位學習資源」為主題，撰寫一句包含 Not only 倒裝且使用精確動詞搭配的學測高分句。',
        context_hint: '建議搭配 bridge the gap / gain access to 等高頻學測搭配詞。',
        reference_answer:
          'Not only do digital learning platforms bridge the educational gap in rural areas, but they also grant students equal access to global knowledge.',
      },
    ],
  },
  {
    pattern_id: 'pat_it_is_adj_that',
    pattern_name: 'It is + 形容詞/過去分詞 + that 子句（虛主詞與客觀評論）',
    formula: 'It is + adj. (imperative / undeniable / crucial) + that + S + (should) + V',
    explanation_zh:
      '以虛主詞 It 開頭取代冗長的名詞子句，適合在學測作文開頭或結論提出客觀主張；若形容詞表示必要性（essential, imperative, vital），that 子句中常用原形動詞（省略 should）。',
    usage_scenarios: [
      '論說文立論句或總結建議',
      '學測翻譯「顯而易見的是…」、「當務之急是…」',
    ],
    basic_example: {
      english: 'It is important that students develop independent thinking skills.',
      chinese: '學生培養獨立思考能力是很重要的。',
    },
    advanced_example: {
      english:
        'It is imperative that young citizens cultivate media literacy before sharing online information.',
      chinese: '年輕公民在分享網路資訊前培養媒體識讀能力是當務之急。',
    },
    common_mistakes: [
      '誤用人稱作主詞，寫出中式英文 "Students are important to develop..."。',
      '將 It is important that 誤寫成 "It is important for that..."。',
      '遺漏 that 後面的完整主詞＋動詞子句，只留下名詞片語。',
    ],
    similar_patterns: [
      {
        pattern: 'It is + adj. + for sb. + to V',
        difference_zh: '後接不定詞片語，較簡潔；that 子句則適合承接較長或需要強調「必須」語氣的完整命題。',
      },
    ],
    target_error_categories: ['Chinese-English Translation Issue', 'Sentence Structure', 'Word Form Error'],
    exercises: [
      {
        mode: 'zh_to_en',
        prompt_zh: '政府制定更嚴格的法規以保護個人資料免於外洩是至關重要的。',
        context_hint: '使用 It is crucial/imperative that ... 並注意「免於…」可用 prevent...from 或 protect...against。',
        reference_answer:
          'It is crucial that the government enforce stricter regulations to protect personal data from leakage.',
      },
      {
        mode: 'situational',
        prompt_zh: '【情境造句】寫一篇給校刊的短評，說明為何高三生在準備考試期間仍須保持充足睡眠。',
        context_hint: '使用 It is undeniable that 或 It is vital that 開頭。',
        reference_answer:
          'It is undeniable that adequate sleep enables senior high students to retain knowledge more effectively.',
      },
      {
        mode: 'rewrite',
        prompt_zh: '請將中式英文改寫為道地虛主詞句型：Consumers are necessary to check food labels carefully.',
        context_hint: '改為 It is necessary that ... 或 It is essential for consumers to ...。',
        reference_answer:
          'It is necessary that consumers check food labels carefully before making a purchase.',
      },
      {
        mode: 'advanced_apply',
        prompt_zh: '結合「人工智慧輔助學習」與「學術誠信」兩個概念，寫出一個高水準的評論句。',
        context_hint: '可使用 It is widely acknowledged that ... 或 It is imperative that ...。',
        reference_answer:
          'It is imperative that learners uphold academic integrity even as AI tools streamline their study routines.',
      },
    ],
  },
  {
    pattern_id: 'pat_participle_construction',
    pattern_name: '分詞構句（省略連接詞與相同主詞）',
    formula: 'V-ing / V-en ..., S + V ...  或  S + V ..., V-ing ...',
    explanation_zh:
      '當主要子句與從屬子句主詞一致時，可省略連接詞與從屬子句主詞，主動動作改為現在分詞 V-ing，被動動作或狀態改為過去分詞 V-en，讓句子更精煉流暢。',
    usage_scenarios: [
      '學測看圖寫作描寫連續動作或人物情緒反應',
      '學測中譯英處理「因為看到…」、「受到…啟發」、「伴隨著…」',
    ],
    basic_example: {
      english: 'Hearing the good news, she smiled brightly.',
      chinese: '聽到這個好消息時，她燦爛地笑了。',
    },
    advanced_example: {
      english:
        'Inspired by her mentor’s perseverance, Maya resolved to pursue medical research in underserved communities.',
      chinese: '受到導師毅力的啟發，Maya 決心在醫療資源匱乏的社區從事醫學研究。',
    },
    common_mistakes: [
      '懸垂分詞錯誤：分詞構句的隱含主詞與主要子句主詞不一致（如誤寫 Walking in the park, a dog bit me）。',
      '把「被…影響/吸引/嚇到」誤用主動 V-ing（如誤寫 Facing by pressure 而非 Faced with pressure）。',
      '兩個完整獨立子句只用逗號連接，忘記把其中一個動詞改為分詞（Comma Splice）。',
    ],
    similar_patterns: [
      {
        pattern: 'With + O + V-ing / V-en / adj.',
        difference_zh: '當兩部分主詞「不同」時，必須使用 with 獨立分詞構句（With night falling, we headed home）。',
      },
    ],
    target_error_categories: ['Sentence Structure', 'Grammar Error', 'Tense Error', 'Unnatural Expression'],
    exercises: [
      {
        mode: 'zh_to_en',
        prompt_zh: '面對氣候變遷帶來的挑戰，許多城市開始推動再生能源。',
        context_hint: '「面對…」可用 Faced with ... 或 Facing ...，注意後面主要子句的主詞必須是 many cities。',
        reference_answer:
          'Faced with the challenges brought about by climate change, many cities have begun promoting renewable energy.',
      },
      {
        mode: 'situational',
        prompt_zh: '【情境造句】描寫一位學生在圖書館準備學測直到深夜，發現只剩自己一人的畫面。',
        context_hint: '以主要動作開頭，並用逗號加上伴隨狀況的分詞片語（, realizing... / , surrounded by...）。',
        reference_answer:
          'Looking up from her textbook at midnight, she noticed the reading room had fallen completely silent.',
      },
      {
        mode: 'rewrite',
        prompt_zh: '請將兩句合併為單一分詞構句：Because the town was damaged by the typhoon, it needed months to recover.',
        context_hint: '被動意義保留過去分詞 Damaged。',
        reference_answer: 'Damaged by the typhoon, the town needed months to recover.',
      },
      {
        mode: 'advanced_apply',
        prompt_zh: '寫一句描寫「台灣傳統夜市文化結合現代減塑理念」的句型，至少包含一個分詞構句。',
        context_hint: '例如 Blending ... with ..., 或 Encouraging visitors to ...。',
        reference_answer:
          'Encouraging vendors to adopt reusable containers, traditional night markets are gradually embracing sustainable practices.',
      },
    ],
  },
  {
    pattern_id: 'pat_relative_clause_non_restrictive',
    pattern_name: '關係代名詞 which 補充說明整件事（非限定用法）',
    formula: 'S + V ..., which + V (單數動詞) ...',
    explanation_zh:
      '在完整子句後加上逗號與 which，代表「這件事」，用來補充說明前面整件事造成的結果或評價；which 後的動詞必須視為第三人稱單數。',
    usage_scenarios: [
      '學測作文解釋某個現象帶來的正面或負面後果',
      '學測翻譯「…，而這使我們能夠…」',
    ],
    basic_example: {
      english: 'He missed the morning train, which made him late for the interview.',
      chinese: '他錯過了早班火車，這使他在面試遲到了。',
    },
    advanced_example: {
      english:
        'Excessive nighttime screen exposure suppresses melatonin production, which consequently undermines sleep quality.',
      chinese: '夜間過度接觸螢幕會抑制褪黑激素分泌，進而削弱睡眠品質。',
    },
    common_mistakes: [
      '逗號後方誤用 that 取代 which（非限定用法不可使用 that）。',
      '直接用逗號接 "it makes..." 造成逗號連接兩句的文法錯誤（Comma Splice）。',
      '忘記 which 代表單數事件，動詞誤用複數型。',
    ],
    similar_patterns: [
      {
        pattern: '..., thereby + V-ing',
        difference_zh: '語氣更精煉書面化，常用於因果推論；, which V 則更易於延伸完整說明。',
      },
    ],
    target_error_categories: ['Relative Clause', 'Sentence Structure', 'Subject-Verb Agreement'],
    exercises: [
      {
        mode: 'zh_to_en',
        prompt_zh: '越來越多人選擇搭乘大眾運輸工具，這大幅減少了城市的碳排放。',
        context_hint: '使用逗號 + which + 單數動詞。',
        reference_answer:
          'More and more people choose to take public transportation, which significantly reduces urban carbon emissions.',
      },
      {
        mode: 'situational',
        prompt_zh: '【情境造句】說明「同學之間成立跨科讀書會」這件事如何幫助大家克服弱科焦慮。',
        context_hint: '請寫出完整句子並用 , which 補充結果。',
        reference_answer:
          'Our class formed a peer study group this semester, which has eased everyone’s anxiety over challenging subjects.',
      },
      {
        mode: 'rewrite',
        prompt_zh: '修正逗號連接錯誤：The bookstore hosts weekly author talks, it attracts young readers.',
        context_hint: '將 , it 改為 , which。',
        reference_answer: 'The bookstore hosts weekly author talks, which attracts young readers.',
      },
      {
        mode: 'advanced_apply',
        prompt_zh: '以「都市公園綠化」為題，寫出包含精準動詞搭配與 , which 子句的句子。',
        context_hint: '可搭配 mitigate the heat island effect 或 foster community ties。',
        reference_answer:
          'Expanding urban green spaces mitigates the heat island effect, which creates a healthier environment for city dwellers.',
      },
    ],
  },
  {
    pattern_id: 'pat_were_it_not_for',
    pattern_name: '假設語氣與條件倒裝（Without / Were it not for / Had it not been for）',
    formula: 'Were it not for + N, S + would + V  /  Had it not been for + N, S + would have + V-en',
    explanation_zh:
      '用來表達「若不是因為某人或某事的幫助/存在，結果就會不同」，與現在事實相反用 Were it not for，與過去事實相反用 Had it not been for，是學測翻譯與作文的高鑑別度句型。',
    usage_scenarios: [
      '學測作文感謝師長、同儕或轉折事件',
      '學測中譯英「要不是有…的支持，我不可能…」',
    ],
    basic_example: {
      english: 'Without clean water, human beings could not survive for long.',
      chinese: '沒有乾淨的水，人類無法存活太久。',
    },
    advanced_example: {
      english:
        'Had it not been for the volunteers’ timely intervention, the coastal wetlands would have suffered irreversible damage.',
      chinese: '要不是志工們及時介入，那片海岸濕地早已遭受不可逆的破壞。',
    },
    common_mistakes: [
      '把與過去事實相反的主要子句誤寫為 would + 原形動詞，而遺漏 have + V-en。',
      '在 Were it not for 後面直接接完整子句而非名詞/名詞片語。',
      '誤把 Had it not been for 混寫成 If it was not for + 過去完成式。',
    ],
    similar_patterns: [
      {
        pattern: 'If it were not for + N / But for + N',
        difference_zh: '意思相同；省略 if 並將 were / had 提前屬於正式倒裝修辭。',
      },
    ],
    target_error_categories: ['Tense Error', 'Preposition Error', 'Sentence Structure'],
    exercises: [
      {
        mode: 'zh_to_en',
        prompt_zh: '要不是昨晚那場及時雨，這座山區的森林大火可能已經蔓延開來。',
        context_hint: '昨晚為過去事實，請用 Had it not been for ... , ... would have + V-en。',
        reference_answer:
          'Had it not been for last night’s timely rain, the wildfire in the mountain area would have spread rapidly.',
      },
      {
        mode: 'situational',
        prompt_zh: '【情境造句】想像如果城市裡完全沒有公共自行車系統，通勤族的生活會受到什麼影響？',
        context_hint: '使用與現在事實相反的 Were it not for ...。',
        reference_answer:
          'Were it not for the public bike-sharing system, daily commuters would face far worse traffic congestion.',
      },
      {
        mode: 'rewrite',
        prompt_zh: '將一般條件句改寫為倒裝假設句：If it had not been for your encouragement, I would have given up.',
        context_hint: '省略 if 並將 had 移至主詞 it 之前。',
        reference_answer: 'Had it not been for your encouragement, I would have given up.',
      },
      {
        mode: 'advanced_apply',
        prompt_zh: '以「團隊合作在緊急救援中的角色」為主題寫出一句過去假設倒裝句。',
        context_hint: '確保名詞片語搭配精確，且時態前後一致。',
        reference_answer:
          'Had it not been for seamless coordination among the rescue teams, the stranded hikers could not have returned safely.',
      },
    ],
  },
];
