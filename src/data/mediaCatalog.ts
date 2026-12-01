import { LayoutConfig, MediaAsset, MediaConfig, PresetProfile, VoiceOption } from '../types/studio';

export const MEDIA_ASSETS: MediaAsset[] = [
  // 9:16 Vertical Backgrounds
  {
    id: 'bg_grid_3d',
    name: 'Lưới 3D Vũ Trụ (Chuẩn Mẫu 1)',
    category: 'bg',
    url: '/assets/aistudio/grid_tunnel_3d_cb9ddb0c.mp4',
    tag: '9:16 Wireframe',
  },
  {
    id: 'bg_cyber_01',
    name: 'Đường Hầm Năng Lượng Xanh',
    category: 'bg',
    url: '/assets/aistudio/bg_cyber_tunnel_01_d23b1964.mp4',
    tag: '9:16 Motion',
  },
  {
    id: 'bg_cyber_02',
    name: 'Đô Thị Khối Lập Phương Neon',
    category: 'bg',
    url: '/assets/aistudio/bg_cyber_tunnel_02_64b4ddfe.mp4',
    tag: '9:16 Abstract',
  },
  {
    id: 'bg_abstract_01',
    name: 'Vòng Xoáy Ngân Hà Trầm',
    category: 'bg',
    url: '/assets/aistudio/bg_dark_abstract_01_4956431e.mp4',
    tag: '9:16 Dark',
  },
  {
    id: 'bg_abstract_02',
    name: 'Hố Đen Ánh Vàng',
    category: 'bg',
    url: '/assets/aistudio/bg_dark_abstract_02_d8790094.mp4',
    tag: '9:16 Dark',
  },
  {
    id: 'bg_rain_01',
    name: 'Mưa Rơi Ngoài Cửa Sổ Chill',
    category: 'bg',
    url: '/assets/aistudio/bg_night_rain_01_e0c92efa.mp4',
    tag: '9:16 Chill',
  },

  // Sub-videos (Meme / Anime / Gameplay B-roll)
  {
    id: 'sub_huh_cat',
    name: 'Mèo Huh?? Ngơ Ngác',
    category: 'sub',
    url: '/assets/aistudio/meme_huh_cat_8dabb026.mp4',
    tag: 'Meme Cat',
  },
  {
    id: 'sub_cat_vibing',
    name: 'Mèo Đeo Tai Nghe Chill',
    category: 'sub',
    url: '/assets/aistudio/meme_cat_vibing_f6f224f4.mp4',
    tag: 'Meme Cat',
  },
  {
    id: 'sub_shocked_guy',
    name: 'Thanh Niên Bàng Hoàng',
    category: 'sub',
    url: '/assets/aistudio/meme_shocked_guy_f283121a.mp4',
    tag: 'Reaction',
  },
  {
    id: 'sub_crying_cat',
    name: 'Mèo Khóc Giơ Ngón Cái OK',
    category: 'sub',
    url: '/assets/aistudio/meme_crying_cat_7d799f1b.mp4',
    tag: 'Meme Cat',
  },
  {
    id: 'sub_happy_cat',
    name: 'Mèo Nhảy Vui Vẻ',
    category: 'sub',
    url: '/assets/aistudio/meme_happy_cat_d3ecf95a.mp4',
    tag: 'Meme Cat',
  },
  {
    id: 'sub_side_eye_dog',
    name: 'Chó Liếc Mắt Nghi Ngờ',
    category: 'sub',
    url: '/assets/aistudio/meme_side_eye_dog_3343de75.mp4',
    tag: 'Reaction',
  },
  {
    id: 'sub_anime_reaction',
    name: 'Anime Ngó Lén Sau Cây',
    category: 'sub',
    url: '/assets/aistudio/meme_anime_reaction_ec907eac.mp4',
    tag: 'Anime',
  },
  {
    id: 'sub_parkour',
    name: 'Minecraft Parkour Gameplay',
    category: 'sub',
    url: '/assets/aistudio/gameplay_parkour_bfc9bbcd.mp4',
    tag: 'Gameplay',
  },
  {
    id: 'sub_cute_cat_01',
    name: 'Mèo Con Leo Ghế Gỗ',
    category: 'sub',
    url: '/assets/aistudio/stock_cute_cat_01_9b83e455.mp4',
    tag: 'Stock Cat',
  },
  {
    id: 'sub_cute_cat_02',
    name: 'Mèo Xám Đeo Kính Râm',
    category: 'sub',
    url: '/assets/aistudio/stock_cute_cat_02_eb2f9223.mp4',
    tag: 'Stock Cat',
  },

  // BGM
  {
    id: 'bgm_lofi_01',
    name: 'Chill Lofi 01 — Nhẹ Nhàng',
    category: 'bgm',
    url: '/assets/aistudio/bgm_chill_lofi_01_dd580353.mp3',
    tag: 'Lofi',
  },
  {
    id: 'bgm_lofi_02',
    name: 'Chill Lofi 02 — Sâu Lắng',
    category: 'bgm',
    url: '/assets/aistudio/bgm_chill_lofi_02_c0d7b0ce.mp3',
    tag: 'Lofi',
  },
  {
    id: 'bgm_lofi_03',
    name: 'Chill Lofi 03 — Êm Dịu',
    category: 'bgm',
    url: '/assets/aistudio/bgm_chill_lofi_03_e3dbbf58.mp3',
    tag: 'Lofi',
  },
  {
    id: 'bgm_story_01',
    name: 'Tâm Sự Đêm Khuya 01',
    category: 'bgm',
    url: '/assets/aistudio/bgm_story_night_01_f50d822c.mp3',
    tag: 'Story',
  },
  {
    id: 'bgm_story_02',
    name: 'Tâm Sự Đêm Khuya 02',
    category: 'bgm',
    url: '/assets/aistudio/bgm_story_night_02_3ffae7cc.mp3',
    tag: 'Story',
  },
  {
    id: 'bgm_upbeat_01',
    name: 'Nhịp Điệu Vui Tươi 01',
    category: 'bgm',
    url: '/assets/aistudio/bgm_upbeat_funny_01_4b7bc45a.mp3',
    tag: 'Upbeat',
  },
  {
    id: 'bgm_upbeat_02',
    name: 'Nhịp Điệu Vui Tươi 02',
    category: 'bgm',
    url: '/assets/aistudio/bgm_upbeat_funny_02_75cd47d2.mp3',
    tag: 'Upbeat',
  },

  // SFX
  {
    id: 'sfx_card_pop',
    name: 'Card Pop Nhẹ Nhàng',
    category: 'sfx',
    url: '/assets/aistudio/card_pop_aaa8063b.wav',
    tag: 'Transition',
  },
  {
    id: 'sfx_pop_01',
    name: 'Pop Bong Bóng 01',
    category: 'sfx',
    url: '/assets/aistudio/sfx_pop_01_14aad475.mp3',
    tag: 'Pop',
  },
  {
    id: 'sfx_pop_02',
    name: 'Pop Bong Bóng 02',
    category: 'sfx',
    url: '/assets/aistudio/sfx_pop_02_58ecb2df.mp3',
    tag: 'Pop',
  },
  {
    id: 'sfx_whoosh_01',
    name: 'Whoosh Lướt Thẻ 01',
    category: 'sfx',
    url: '/assets/aistudio/sfx_whoosh_01_8af9843a.mp3',
    tag: 'Whoosh',
  },
  {
    id: 'sfx_whoosh_02',
    name: 'Whoosh Lướt Thẻ 02',
    category: 'sfx',
    url: '/assets/aistudio/sfx_whoosh_02_5a20424f.mp3',
    tag: 'Whoosh',
  },
  {
    id: 'sfx_vine_boom',
    name: 'Meme Vine Boom',
    category: 'sfx',
    url: '/assets/aistudio/meme_vine_boom_c4dadbc0.mp3',
    tag: 'Meme',
  },
  {
    id: 'sfx_bruh',
    name: 'Meme Bruh',
    category: 'sfx',
    url: '/assets/aistudio/meme_bruh_6a04c344.mp3',
    tag: 'Meme',
  },
  {
    id: 'sfx_anime_wow',
    name: 'Meme Anime Wow',
    category: 'sfx',
    url: '/assets/aistudio/meme_anime_wow_5118c619.mp3',
    tag: 'Meme',
  },
  {
    id: 'sfx_rizz',
    name: 'Meme Rizz',
    category: 'sfx',
    url: '/assets/aistudio/meme_rizz_dbbde7a7.mp3',
    tag: 'Meme',
  },
  {
    id: 'sfx_ui_click',
    name: 'UI Click Gọn',
    category: 'sfx',
    url: '/assets/aistudio/ui_click_a6611f1a.mp3',
    tag: 'Click',
  },
];

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'vi_kore_sweet',
    prebuiltName: 'Kore',
    displayName: 'Ngọc Huyền — Nữ Ngọt Ngào Tự Nhiên',
    persona: 'Nữ trẻ trung, phát âm tiếng Việt chuẩn, đọc bình luận tâm sự và câu hỏi cộng đồng tự nhiên.',
    stylePrompt: 'Speak naturally in standard Vietnamese with warm, conversational, clear youthful female tone at a brisk social-video pace.',
    badge: 'Gemini TTS · Nữ',
  },
  {
    id: 'vi_zephyr_bright',
    prebuiltName: 'Zephyr',
    displayName: 'Minh Thư — Nữ Tươi Vui Bắt Trend',
    persona: 'Giọng nữ năng lượng cao, hợp đọc các bình luận hài hước, hóng chuyện Threads.',
    stylePrompt: 'Speak in expressive, lively Vietnamese with bright female inflection and engaging TikTok/Shorts storytelling rhythm.',
    badge: 'Gemini TTS · Nữ',
  },
  {
    id: 'vi_charon_deep',
    prebuiltName: 'Charon',
    displayName: 'Hải Đăng — Nam Trầm Ấm Kể Chuyện',
    persona: 'Giọng nam trầm sâu lắng, hợp video tâm sự đêm khuya hoặc chuỗi bài viết dài.',
    stylePrompt: 'Speak in calm, warm, deep male Vietnamese voice with steady, reflective late-night storytelling cadence.',
    badge: 'Gemini TTS · Nam',
  },
  {
    id: 'vi_puck_witty',
    prebuiltName: 'Puck',
    displayName: 'Thiện Minh — Nam Trẻ Hóm Hỉnh',
    persona: 'Giọng nam nhanh nhẹn, dí dỏm, chuyên trị các bình luận meme và phản biện.',
    stylePrompt: 'Speak in energetic, witty young male Vietnamese voice with crisp articulation and playful timing.',
    badge: 'Gemini TTS · Nam',
  },
  {
    id: 'vi_fenrir_bold',
    prebuiltName: 'Fenrir',
    displayName: 'Quốc Bảo — Nam Dứt Khoát Mạnh Mẽ',
    persona: 'Giọng nam dứt khoát, rõ ràng, phù hợp các chủ đề tranh luận hoặc review.',
    stylePrompt: 'Speak in confident, clear, firm male Vietnamese voice with natural emphasis on key words.',
    badge: 'Gemini TTS · Nam',
  },
];

export const DEFAULT_LAYOUT: LayoutConfig = {
  cardXPct: 50,
  cardYPct: 28,
  cardScalePct: 108,
  cardRadiusPx: 0,
  cardTheme: 'light',
  hideUsername: false,
  subEnabled: true,
  subXPct: 50,
  subYPct: 64,
  subWPct: 86,
  subHPct: 26,
  subRadiusPx: 0,
  subFit: 'cover',
};

export const DEFAULT_MEDIA: MediaConfig = {
  selectedBgIds: ['bg_grid_3d'],
  selectedSubIds: ['sub_huh_cat', 'sub_cat_vibing', 'sub_cute_cat_02', 'sub_shocked_guy', 'sub_happy_cat'],
  selectedBgmIds: ['bgm_lofi_01', 'bgm_lofi_02'],
  selectedSfxIds: ['sfx_card_pop', 'sfx_pop_01'],
  bgmEnabled: true,
  bgmVolumePct: 20,
  sfxEnabled: false,
  sfxVolumePct: 40,
};

export const DEFAULT_PRESETS: PresetProfile[] = [
  {
    id: 'preset_community_v1',
    name: 'Bình Luận Cộng Đồng (Giống Video Mẫu 1)',
    commentMode: 'top_likes_with_author',
    maxComments: 6,
    voiceSpeed: 1.2,
    voiceAssignMode: 'random',
    selectedVoices: ['vi_kore_sweet', 'vi_puck_witty', 'vi_zephyr_bright', 'vi_charon_deep'],
    layout: { ...DEFAULT_LAYOUT },
    media: { ...DEFAULT_MEDIA },
  },
  {
    id: 'preset_story_night',
    name: 'Kể Chuyện Dài Tác Giả (Storytelling)',
    commentMode: 'author_only',
    maxComments: 10,
    voiceSpeed: 1.15,
    voiceAssignMode: 'single',
    selectedVoices: ['vi_charon_deep'],
    layout: {
      ...DEFAULT_LAYOUT,
      cardYPct: 33,
      cardScalePct: 110,
      cardRadiusPx: 12,
      cardTheme: 'dark',
      subYPct: 68,
      subWPct: 88,
      subHPct: 24,
      subRadiusPx: 12,
    },
    media: {
      selectedBgIds: ['bg_abstract_01', 'bg_rain_01'],
      selectedSubIds: ['sub_cute_cat_01', 'sub_anime_reaction'],
      selectedBgmIds: ['bgm_story_01', 'bgm_story_02'],
      selectedSfxIds: ['sfx_card_pop'],
      bgmEnabled: true,
      bgmVolumePct: 18,
      sfxEnabled: false,
      sfxVolumePct: 0,
    },
  },
  {
    id: 'preset_meme_sfx',
    name: 'Bình Luận Hài Meme (Có SFX Chuyển Cảnh)',
    commentMode: 'top_likes_no_author',
    maxComments: 8,
    voiceSpeed: 1.25,
    voiceAssignMode: 'random',
    selectedVoices: ['vi_zephyr_bright', 'vi_puck_witty', 'vi_fenrir_bold', 'vi_kore_sweet'],
    layout: { ...DEFAULT_LAYOUT },
    media: {
      selectedBgIds: ['bg_cyber_01', 'bg_cyber_02'],
      selectedSubIds: ['sub_huh_cat', 'sub_crying_cat', 'sub_side_eye_dog', 'sub_parkour'],
      selectedBgmIds: ['bgm_upbeat_01', 'bgm_upbeat_02'],
      selectedSfxIds: ['sfx_vine_boom', 'sfx_pop_01', 'sfx_whoosh_01'],
      bgmEnabled: true,
      bgmVolumePct: 22,
      sfxEnabled: true,
      sfxVolumePct: 40,
    },
  },
];

export const SAMPLE_VIDEO1_SCRIPT = `@yumemikawa | 7800: Có ai thích từ “nức nở” trong tiếng Việt giống mình không. Đối với mình đây là từ mình thích nhất. Nó rất đặc biệt và mình ko tìm đc bất cứ từ nước ngoài nào cho mình cảm giác giống nó hết

@threednatam_ | 1100: Từ tiếng Việt mình thích nhất là chữ “thương”. Trong tiếng Anh dù từ nào đi nữa nó cũng không trọn gói được cái tình và cái ý của chữ “thương”.

@griffin.jinbe.67 | 1000: với t thì là từ “thổn thức”, nó diễn tả cảm xúc dâng trào, gần như nức nở nhưng lại lặng im trong lòng.

@putimain | 565: tui thích từ dỗi nữa =)))) kiểu chẳng tìm được cái từ nào ở nc bạn mang cái nghĩa nũng nịu nnay

@motchaucay | 410: tôi lại ấn tượng với từ “lả lơi” 😍 nói chung khả năng biểu đạt của tiếng Việt quá đỉnh, chỉ một từ ngữ nhỏ bé, khi đọc lên đã gợi bao nhiêu hình dung

@mem_tra_can | 233: của tui là “thanh” tui có cảm giác nó sạch mà nó mát vl :)))`;
