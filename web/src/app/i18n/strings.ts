import type { Difficulty } from '../../engine/ai';
import type { BoardTheme } from '../game/game-controller';

/**
 * Every word the app shows, in English and in Moroccan Darija (Arabic letters, everyday
 * wording, not formal Arabic). One object per language, the same shape: a sentence with
 * something in it (a name, a square, a count) is a function.
 *
 * Word choices agreed with the user: coins = ريال (silver), a game = طرح, your move = نوبتك,
 * Resign = استسلام. Square names (a1…h8) and digits stay as they are in both languages.
 */
export interface Strings {
  lang: 'en' | 'ar';
  /** This language's name, shown beside its flag on the language switch. */
  languageName: string;
  switchLanguage: string;

  white: string;
  black: string;
  you: string;
  computer: string;
  opponent: string;
  levels: Record<Difficulty, string>;
  themes: Record<BoardTheme, string>;

  home: {
    region: string;
    quickPlay: string;
    play: string;
    change: string;
    modes: string;
    vsComputer: string;
    vsComputerSub: string;
    pvp: string;
    pvpSub: string;
    online: string;
    onlineSub: string;
    onlineUnavailable: string;
    back: string;
    room: string;
    createRoom: string;
    joinRoom: string;
    roomCode: string;
    difficulty: string;
    playAs: string;
    moveTimer: string;
    noTimer: string;
    seconds: (n: number) => string;
    minutes: (n: number) => string;
    timerHint: string;
    board: string;
    boardPattern: string;
    startGame: string;
    connecting: string;
  };

  game: {
    menu: string;
    sound: string;
    actions: string;
    undo: string;
    newGame: string;
    offerDraw: string;
    drawOffered: string;
    resign: string;
    yesResign: string;
    keepPlaying: string;
    leaveRoom: string;
    more: string;
    music: string;
    vibration: string;
    /** Shown, for screen readers, by the computer's bar while it picks a move. */
    thinking: string;
    close: string;
    strictMode: string;
    rules: string;
    rulesList: string[];
    captured: (name: string, n: number) => string;
    clock: (name: string, time: string) => string;
    drawOfferFromOpponent: string;
    accept: string;
    decline: string;
    opponentNotBack: string;
    claimWin: string;
    keepWaiting: string;
  };

  status: {
    yourMove: string;
    opponentsMove: string;
    toMove: (side: string) => string;
    thinking: string;
    chooseWay: string;
    reconnecting: string;
    roomGone: string;
    waitingForFriend: (code: string) => string;
    opponentGone: (minutes: number) => string;
    youWin: string;
    youLose: string;
    sideWins: (side: string) => string;
    drawAgreed: string;
    draw50: string;
  };

  setup: {
    pvp: string;
    online: (side: string) => string;
    computer: (level: string) => string;
  };

  nfikh: {
    youTook: (them: string, square: string) => string;
    theyTook: (them: string, square: string) => string;
    sideTook: (taker: string, loser: string, square: string) => string;
    theComputer: string;
    yourOpponent: string;
  };

  timeout: {
    inARow: (count: number, max: number) => string;
    pvp: (side: string, next: string, inARow: string) => string;
    you: (inARow: string) => string;
    them: (name: string, inARow: string) => string;
  };

  duel: {
    /** The action button, and the fight screen's name. */
    duel: string;
    offerTitle: string;
    /** "Your 1 king against its 4 men…" */
    offerBody: (yours: string, theirs: string) => string;
    stakeUnderdog: string;
    stakeFavourite: string;
    stakeLevel: string;
    accept: string;
    decline: string;
    /** "1 king", "4 men", "2 men and 1 king". */
    roster: (men: number, kings: number) => string;
    king: string;
    man: string;
    fight: string;
    ko: string;
    timeUp: string;
    youWin: string;
    youLose: string;
    draw: string;
    left: string;
    right: string;
    jump: string;
    punch: string;
    kick: string;
    block: string;
    keysHelp: string;
    timeLeft: (seconds: number) => string;
    health: (who: string, percent: number) => string;
  };
  over: {
    draw: string;
    drawAgreed: string;
    draw50: string;
    youWin: string;
    youLose: string;
    sideWins: (side: string) => string;
    theComputer: string;
    yourOpponent: string;
    themOutOfTime: (them: string, n: number) => string;
    youOutOfTime: (n: number) => string;
    sideOutOfTime: (side: string, n: number) => string;
    themResigned: string;
    youResigned: string;
    themGone: string;
    youGone: string;
    themNoMoves: (them: string) => string;
    youNoMoves: string;
    duelWon: (stake: number) => string;
    duelLost: (stake: number) => string;
    duelDraw: string;
    sideNoMoves: (side: string) => string;
    rematch: string;
    home: string;
    cancel: string;
    noThanks: string;
    rematchAsked: string;
    rematchWanted: string;
  };

  tap: {
    empty: string;
    unreachable: string;
    opponent: string;
    stuck: string;
    route: string;
    reconnecting: string;
    waitFriend: string;
    waitOpponent: string;
    waitComputer: string;
  };

  announce: {
    played: (who: string, route: string) => string;
    to: string;
    takes: string;
    piecesCaptured: (n: number) => string;
    kingCaptured: string;
    promoted: string;
    undone: string;
  };

  room: {
    region: string;
    label: string;
    hint: string;
    linkCopied: string;
    shareInvite: string;
    copyInvite: string;
    codeCopied: string;
    copyCode: string;
    leave: string;
    chip: string;
    noTimer: string;
    perMoveSeconds: (n: number) => string;
    perMoveMinutes: (n: number) => string;
  };
}

export const EN: Strings = {
  lang: 'en',
  languageName: 'English',
  switchLanguage: 'Switch to Darija',

  white: 'White',
  black: 'Black',
  you: 'You',
  computer: 'Computer',
  opponent: 'Opponent',
  levels: { beginner: 'Beginner', easy: 'Easy', intermediate: 'Intermediate', hard: 'Hard', 'very-hard': 'Very hard' },
  themes: { classic: 'Classic', wood: 'Wood', green: 'Green' },

  home: {
    region: 'New game',
    quickPlay: 'Quick play',
    play: 'Play',
    change: 'Change',
    modes: 'Opponent',
    vsComputer: 'Vs computer',
    vsComputerSub: 'Five levels, Beginner to Very hard',
    pvp: '1v1',
    pvpSub: 'Same phone, pass and play',
    online: 'Online',
    onlineSub: 'Invite a friend by code',
    onlineUnavailable: "Online games aren't available right now. You can still play the computer or a friend on this device.",
    back: 'Back',
    room: 'Room',
    createRoom: 'Create room',
    joinRoom: 'Join room',
    roomCode: 'Room code',
    difficulty: 'Difficulty',
    playAs: 'Play as',
    moveTimer: 'Move timer',
    noTimer: 'No timer',
    seconds: (n) => `${n}s`,
    minutes: (n) => `${n} min`,
    timerHint: 'Out of time: the turn is skipped. Three in a row lose the game.',
    board: 'Board',
    boardPattern: 'Board pattern',
    startGame: 'Start game',
    connecting: 'Connecting…',
  },

  game: {
    menu: 'Menu',
    sound: 'Sound',
    actions: 'Game actions',
    undo: 'Undo',
    newGame: 'New game',
    offerDraw: 'Offer draw',
    drawOffered: 'Draw offered',
    resign: 'Resign',
    yesResign: 'Yes, resign',
    keepPlaying: 'Keep playing',
    leaveRoom: 'Leave room',
    more: 'More',
    music: 'Music',
    vibration: 'Vibration',
    thinking: 'Thinking…',
    close: 'Close',
    strictMode: 'Strict mode — if you capture, you must take the most pieces you can',
    rules: 'Rules',
    rulesList: [
      'Men move one square diagonally forward, and capture forward only, by jumping an adjacent enemy piece.',
      'Capturing is optional, but a piece that starts capturing must keep capturing while it can.',
      'Nfikh: if your opponent could have captured and didn\'t, tap the piece that could have captured to take it off the board, then make your move. Only on the very next turn.',
      'A man only becomes a king if its move ends on the far row.',
      'Kings fly any distance along a diagonal, and capture at any distance, in any direction.',
      'You lose if you have no legal move. 50 quiet moves in a row (no capture, no man move) is a draw.',
      'With a move timer, running out of time skips your turn. Three skipped turns in a row lose the game.',
    ],
    captured: (name, n) => `${name} captured ${n}`,
    clock: (name, time) => `${name} clock ${time}`,
    drawOfferFromOpponent: 'Your opponent offers a draw.',
    accept: 'Accept',
    decline: 'Decline',
    opponentNotBack: "Your opponent hasn't come back.",
    claimWin: 'Claim win',
    keepWaiting: 'Keep waiting',
  },

  status: {
    yourMove: 'Your move.',
    opponentsMove: "Opponent's move.",
    toMove: (side) => `${side} to move.`,
    thinking: 'Computer is thinking…',
    chooseWay: 'More than one way to get there: tap the way to go.',
    reconnecting: 'Connection lost. Reconnecting…',
    roomGone: 'This game is no longer on the server. Leave the room to start a new one.',
    waitingForFriend: (code) => `Waiting for your friend to join room ${code}…`,
    opponentGone: (minutes) => `Your opponent lost connection${minutes < 1 ? '' : ` ${minutes} min ago`}. Waiting for them to come back…`,
    youWin: 'You win!',
    youLose: 'You lose.',
    sideWins: (side) => `${side} wins!`,
    drawAgreed: 'Draw by agreement.',
    draw50: 'Draw — 50 moves with no capture.',
  },

  setup: {
    pvp: '1v1',
    online: (side) => `Online · You play ${side}`,
    computer: (level) => `Vs computer · ${level}`,
  },

  nfikh: {
    youTook: (them, square) => `Nfikh! You took ${them}'s piece on ${square}: it missed a capture.`,
    theyTook: (them, square) => `Nfikh! ${them.charAt(0).toUpperCase() + them.slice(1)} took your piece on ${square}: you missed a capture.`,
    sideTook: (taker, loser, square) => `Nfikh! ${taker} took ${loser}'s piece on ${square}: it missed a capture.`,
    theComputer: 'the computer',
    yourOpponent: 'your opponent',
  },

  timeout: {
    inARow: (count, max) => `Time-outs in a row: ${count} of ${max}.`,
    pvp: (side, next, inARow) => `${side} ran out of time: ${next} to move. ${inARow}`,
    you: (inARow) => `You ran out of time: your turn was skipped. ${inARow}`,
    them: (name, inARow) => `${name} ran out of time: your move again. ${inARow}`,
  },

  duel: {
    duel: 'Duel',
    offerTitle: 'Duel the computer?',
    offerBody: (yours, theirs) => `Your ${yours} against its ${theirs}, as stick fighters, one at a time. Kings hit harder.`,
    stakeUnderdog: 'Win: a normal win. Lose: you lose double.',
    stakeFavourite: 'Win: double. Lose: a normal loss.',
    stakeLevel: 'Win or lose: a normal game.',
    accept: 'Fight!',
    decline: 'Not now',
    roster: (men, kings) =>
      [men ? `${men} ${men === 1 ? 'man' : 'men'}` : '', kings ? `${kings} ${kings === 1 ? 'king' : 'kings'}` : '']
        .filter(Boolean)
        .join(' and '),
    king: 'King',
    man: 'Man',
    fight: 'Fight!',
    ko: 'K.O.!',
    timeUp: 'Time!',
    youWin: 'You win the duel!',
    youLose: 'You lose the duel',
    draw: 'The duel is a draw',
    left: 'Move left',
    right: 'Move right',
    jump: 'Jump',
    punch: 'Punch',
    kick: 'Kick',
    block: 'Block',
    keysHelp: 'Keys: ← → move, ↑ jump, J punch, K kick, L block',
    timeLeft: (s) => `${s} seconds left`,
    health: (who, p) => `${who}: ${p}% health`,
  },
  over: {
    draw: 'Draw',
    drawAgreed: 'Draw by agreement.',
    draw50: '50 moves in a row with no capture and no man moving.',
    youWin: 'You win!',
    youLose: 'You lose',
    sideWins: (side) => `${side} wins!`,
    theComputer: 'The computer',
    yourOpponent: 'Your opponent',
    themOutOfTime: (them, n) => `${them} ran out of time ${n} turns in a row.`,
    youOutOfTime: (n) => `You ran out of time ${n} turns in a row.`,
    sideOutOfTime: (side, n) => `${side} ran out of time ${n} turns in a row.`,
    themResigned: 'Your opponent resigned.',
    youResigned: 'You resigned.',
    themGone: "Your opponent didn't come back.",
    youGone: "You didn't come back in time.",
    themNoMoves: (them) => `${them} has no legal move left.`,
    youNoMoves: 'You have no legal move left.',
    duelWon: (stake) => (stake === 2 ? 'Won in a duel: double!' : 'Won in a duel.'),
    duelLost: (stake) => (stake === 2 ? 'Lost the duel: double the loss.' : 'Lost the duel.'),
    duelDraw: 'The duel ended level.',
    sideNoMoves: (side) => `${side} has no legal move left.`,
    rematch: 'Rematch',
    home: 'Home',
    cancel: 'Cancel',
    noThanks: 'No thanks',
    rematchAsked: 'Rematch asked. Waiting for your opponent…',
    rematchWanted: 'Your opponent wants a rematch.',
  },

  tap: {
    empty: 'Pick one of your pieces first.',
    unreachable: "That piece can't go there.",
    opponent: "You can't take that piece.",
    stuck: "That piece can't move.",
    route: 'Tap a marked square to choose the way.',
    reconnecting: 'Reconnecting… one moment.',
    waitFriend: 'Wait for your friend to join.',
    waitOpponent: "Wait for your opponent's move.",
    waitComputer: "Wait for the computer's move.",
  },

  announce: {
    played: (who, route) => `${who} played ${route}.`,
    to: ' to ',
    takes: ' takes ',
    piecesCaptured: (n) => `${n} pieces captured`,
    kingCaptured: 'a king captured',
    promoted: 'promoted to king',
    undone: 'Your last move was taken back.',
  },

  room: {
    region: 'Online room',
    label: 'Room code',
    hint: 'Send this code to a friend. They pick Online → Join room.',
    linkCopied: 'Link copied',
    shareInvite: 'Share invite',
    copyInvite: 'Copy invite link',
    codeCopied: 'Code copied',
    copyCode: 'Copy room code',
    leave: 'Leave room',
    chip: 'Room',
    noTimer: 'No move timer',
    perMoveSeconds: (n) => `${n}s per move`,
    perMoveMinutes: (n) => `${n} min per move`,
  },
};

export const AR: Strings = {
  lang: 'ar',
  languageName: 'الدارجة',
  switchLanguage: 'Switch to English',

  white: 'البيض',
  black: 'الكحل',
  you: 'أنا',
  computer: 'الكمبيوتر',
  opponent: 'الخصم',
  levels: { beginner: 'مبتدئ', easy: 'ساهل', intermediate: 'متوسط', hard: 'صعيب', 'very-hard': 'صعيب بزاف' },
  themes: { classic: 'كلاسيك', wood: 'خشب', green: 'خضرا' },

  home: {
    region: 'طرح جديد',
    quickPlay: 'لعب دغيا',
    play: 'لعب',
    change: 'بدّل',
    modes: 'ضد شكون',
    vsComputer: 'ضد الكمبيوتر',
    vsComputerSub: 'خمسة د المستويات، من مبتدئ حتى لصعيب بزاف',
    pvp: '1 ضد 1',
    pvpSub: 'نفس التيليفون، دوّزوه بيناتكم',
    online: 'أونلاين',
    onlineSub: 'عيّط لصاحبك بالكود',
    onlineUnavailable: 'اللعب أونلاين ما خدّامش دابا. تقدر تلعب ضد الكمبيوتر ولا مع صاحبك فنفس التيليفون.',
    back: 'رجع',
    room: 'الغرفة',
    createRoom: 'دير غرفة',
    joinRoom: 'دخل لغرفة',
    roomCode: 'كود الغرفة',
    difficulty: 'المستوى',
    playAs: 'تلعب بـ',
    moveTimer: 'الوقت ديال كل حركة',
    noTimer: 'بلا وقت',
    seconds: (n) => `${n} ثانية`,
    minutes: (n) => `${n} دقيقة`,
    timerHint: 'إلا سالا الوقت كتدوز النوبة. تلاتة د المرات ورا بعضهم كتخسر الطرح.',
    board: 'الطابلة',
    boardPattern: 'شكل الطابلة',
    startGame: 'بدا الطرح',
    connecting: 'كيتّاصل…',
  },

  game: {
    menu: 'رجع للرئيسية',
    sound: 'الصوت',
    actions: 'شنو تدير',
    undo: 'رجّع',
    newGame: 'طرح جديد',
    offerDraw: 'تعادل؟',
    drawOffered: 'طلبتي التعادل',
    resign: 'استسلام',
    yesResign: 'إيه، استسلم',
    keepPlaying: 'كمّل اللعب',
    leaveRoom: 'خرج من الغرفة',
    more: 'زيد',
    music: 'الموسيقى',
    vibration: 'الاهتزاز',
    thinking: 'كيفكّر…',
    close: 'سدّ',
    strictMode: 'القاعدة الصارمة: إلا كليتي، خاصك تاكل أكثر ما تقدر',
    rules: 'القواعد',
    rulesList: [
      'الحجرة كتمشي خطوة وحدة لقدّام فالمورّب، وكتاكل غير لقدّام: كتنقز على حجرة ديال الخصم لاصقة فيها.',
      'الماكلة ماشي واجبة، ولكن إلا بدات شي حجرة كتاكل، خاصها تكمّل تاكل حتى ما يبقاش.',
      'النفيخ: إلا كان الخصم يقدر ياكل وما كلاش، ضغط على الحجرة اللي كانت تقدر تاكل وحيّدها من الطابلة، ومن بعد لعب. غير فالنوبة اللي جاية نيشان.',
      'الحجرة كتولّي ملك غير إلا سالات الحركة ديالها فالصف اللخر.',
      'الملك كيطير فالمورّب قدّ ما بغا، وكياكل من بعيد، فكل جهة.',
      'إلا ما بقات عندك حتى حركة كتخسر. 50 حركة ورا بعضها بلا ماكلة وبلا ما تتحرك حتى حجرة: تعادل.',
      'مع الوقت: إلا سالا ليك الوقت كتدوز نوبتك. تلاتة د المرات ورا بعضهم كتخسر الطرح.',
    ],
    captured: (name, n) => `${name} كلا ${n}`,
    clock: (name, time) => `الوقت ديال ${name} ${time}`,
    drawOfferFromOpponent: 'الخصم كيطلب التعادل.',
    accept: 'قبل',
    decline: 'لا',
    opponentNotBack: 'الخصم ما رجعش.',
    claimWin: 'خود الربحة',
    keepWaiting: 'تسنّاه',
  },

  status: {
    yourMove: 'نوبتك.',
    opponentsMove: 'نوبة الخصم.',
    toMove: (side) => `نوبة ${side}.`,
    thinking: 'الكمبيوتر كيفكّر…',
    chooseWay: 'كاين أكثر من طريق: ضغط على الطريق اللي بغيتي.',
    reconnecting: 'تقطع الاتصال. كنعاودو نتّاصلو…',
    roomGone: 'هاد الطرح ما بقاش فالسيرفر. خرج من الغرفة باش تبدا طرح جديد.',
    waitingForFriend: (code) => `كنتسناو صاحبك يدخل للغرفة ${code}…`,
    opponentGone: (minutes) => `الخصم تقطع عليه الاتصال${minutes < 1 ? '' : ` هادي ${minutes} دقيقة`}. كنتسناوه يرجع…`,
    youWin: 'ربحتي!',
    youLose: 'خسرتي.',
    sideWins: (side) => `ربحو ${side}!`,
    drawAgreed: 'تعادل بالاتفاق.',
    draw50: 'تعادل: 50 حركة بلا ماكلة.',
  },

  setup: {
    pvp: '1 ضد 1',
    online: (side) => `أونلاين · كتلعب بـ${side}`,
    computer: (level) => `ضد الكمبيوتر · ${level}`,
  },

  nfikh: {
    youTook: (them, square) => `نفيخ! خديتي الحجرة ديال ${them} فـ ${square}: ما كلاتش.`,
    theyTook: (them, square) => `نفيخ! ${them} خدا الحجرة ديالك فـ ${square}: ما كليتيش.`,
    sideTook: (taker, loser, square) => `نفيخ! ${taker} خداو الحجرة ديال ${loser} فـ ${square}: ما كلاتش.`,
    theComputer: 'الكمبيوتر',
    yourOpponent: 'الخصم',
  },

  timeout: {
    inARow: (count, max) => `سالا الوقت ورا بعضو: ${count} من ${max}.`,
    pvp: (side, next, inARow) => `سالا الوقت على ${side}: نوبة ${next}. ${inARow}`,
    you: (inARow) => `سالا ليك الوقت: دازت نوبتك. ${inARow}`,
    them: (name, inARow) => `سالا الوقت على ${name}: عاوتاني نوبتك. ${inARow}`,
  },

  duel: {
    duel: 'مبارزة',
    offerTitle: 'تبارز مع الكمبيوتر؟',
    offerBody: (yours, theirs) => `${yours} ديالك ضد ${theirs} ديالو، بحال المقاتلين، واحد بواحد. الملوك كيضربو قوي.`,
    stakeUnderdog: 'إلا ربحتي: ربحة عادية. إلا خسرتي: كتخسر جوج مرات.',
    stakeFavourite: 'إلا ربحتي: جوج مرات. إلا خسرتي: خسارة عادية.',
    stakeLevel: 'ربحتي ولا خسرتي: طرح عادي.',
    accept: 'يلّاه!',
    decline: 'ماشي دابا',
    roster: (men, kings) =>
      [men ? (men === 1 ? 'حجرة' : `${men} حجرات`) : '', kings ? (kings === 1 ? 'ملك' : `${kings} ملوك`) : '']
        .filter(Boolean)
        .join(' و '),
    king: 'ملك',
    man: 'حجرة',
    fight: 'يلّاه!',
    ko: 'K.O.!',
    timeUp: 'سالا الوقت!',
    youWin: 'ربحتي المبارزة!',
    youLose: 'خسرتي المبارزة',
    draw: 'المبارزة تعادل',
    left: 'ليسر',
    right: 'ليمن',
    jump: 'نقز',
    punch: 'بونية',
    kick: 'شوطة',
    block: 'دفاع',
    keysHelp: 'الأزرار: ← → تحرك، ↑ نقز، J بونية، K شوطة، L دفاع',
    timeLeft: (s) => `بقات ${s} ثانية`,
    health: (who, p) => `${who}: ${p}% ديال الصحة`,
  },
  over: {
    draw: 'تعادل',
    drawAgreed: 'تعادل بالاتفاق.',
    draw50: '50 حركة ورا بعضها بلا ماكلة وبلا ما تتحرك حتى حجرة.',
    youWin: 'ربحتي!',
    youLose: 'خسرتي',
    sideWins: (side) => `ربحو ${side}!`,
    theComputer: 'الكمبيوتر',
    yourOpponent: 'الخصم',
    themOutOfTime: (them, n) => `سالا الوقت على ${them} ${n} د المرات ورا بعضهم.`,
    youOutOfTime: (n) => `سالا ليك الوقت ${n} د المرات ورا بعضهم.`,
    sideOutOfTime: (side, n) => `سالا الوقت على ${side} ${n} د المرات ورا بعضهم.`,
    themResigned: 'الخصم استسلم.',
    youResigned: 'استسلمتي.',
    themGone: 'الخصم ما رجعش.',
    youGone: 'ما رجعتيش فالوقت.',
    themNoMoves: (them) => `${them} ما بقات عندو حتى حركة.`,
    youNoMoves: 'ما بقات عندك حتى حركة.',
    duelWon: (stake) => (stake === 2 ? 'ربحتي فالمبارزة: جوج مرات!' : 'ربحتي فالمبارزة.'),
    duelLost: (stake) => (stake === 2 ? 'خسرتي المبارزة: الخسارة جوج مرات.' : 'خسرتي المبارزة.'),
    duelDraw: 'المبارزة سالات بالتعادل.',
    sideNoMoves: (side) => `${side} ما بقات عندهم حتى حركة.`,
    rematch: 'عاود',
    home: 'الرئيسية',
    cancel: 'لغي',
    noThanks: 'لا، شكرا',
    rematchAsked: 'طلبتي تعاودو. كنتسناو الخصم…',
    rematchWanted: 'الخصم بغا تعاودو.',
  },

  tap: {
    empty: 'ختار شي حجرة ديالك لول.',
    unreachable: 'هاد الحجرة ما تقدرش تمشي لتما.',
    opponent: 'ما تقدرش تاخد هاد الحجرة.',
    stuck: 'هاد الحجرة ما تقدرش تتحرك.',
    route: 'ضغط على مربع معلّم باش تختار الطريق.',
    reconnecting: 'كنعاودو نتّاصلو… لحظة.',
    waitFriend: 'تسنّى صاحبك يدخل.',
    waitOpponent: 'تسنّى الخصم يلعب.',
    waitComputer: 'تسنّى الكمبيوتر يلعب.',
  },

  announce: {
    played: (who, route) => `${who} لعب ${route}.`,
    to: ' لـ ',
    takes: ' كلا ',
    piecesCaptured: (n) => `كلا ${n} د الحجرات`,
    kingCaptured: 'كلا ملك',
    promoted: 'ولّى ملك',
    undone: 'الحركة اللخرة ديالك رجعات.',
  },

  room: {
    region: 'الغرفة أونلاين',
    label: 'كود الغرفة',
    hint: 'صيفط هاد الكود لصاحبك. يختار أونلاين ← دخل لغرفة.',
    linkCopied: 'تكوبيا الرابط',
    shareInvite: 'بارطاجي الدعوة',
    copyInvite: 'كوبي رابط الدعوة',
    codeCopied: 'تكوبيا الكود',
    copyCode: 'كوبي الكود',
    leave: 'خرج من الغرفة',
    chip: 'الغرفة',
    noTimer: 'بلا وقت',
    perMoveSeconds: (n) => `${n} ثانية لكل حركة`,
    perMoveMinutes: (n) => `${n} دقيقة لكل حركة`,
  },
};

export const STRINGS: Record<'en' | 'ar', Strings> = { en: EN, ar: AR };
