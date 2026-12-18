/**
 * Decision routing (Zain 2026-12-17): "esko pata nhi chalta
 * konsa kam browser ka hai konsa chrome browser ka konsa pc ka".
 * One classifier decides WHERE a request runs, with a reason
 * and confidence, logged by the host. Ask only when truly
 * ambiguous. Rules:
 *  - Google / login / account work        -> Chrome
 *  - public web / search / video          -> Kelik Browser
 *    (unless user says Chrome / current tab -> Chrome)
 *  - files / programs / system            -> PC terminal
 *  - screen icon / desktop click          -> PC mouse
 *  - questions / talk                     -> chat, no browser
 *  - website create                       -> chat details + engine
 *  - robot / game commands                -> robot / game
 */
const R = (surface, confidence, reason) => ({ surface, confidence, reason, ask: false });
export function routeDecision(raw, context = {}) {
    const t = ` ${String(raw ?? "").toLowerCase().replace(/\s+/g, " ").trim()} `;
    const has = (re) => re.test(t);
    if (!t.trim())
        return { surface: "chat", confidence: 0.4, reason: "empty request", ask: true, question: "Kya karna hai Zain? / What would you like me to do?" };
    // Negation / stop of everything: chat.
    if (/^\s*(stop|ruk jao|band karo|rehne do|never mind|cancel)\s*$/.test(t.trim()))
        return R("chat", 0.95, "bare stop: nothing to route");
    // Kelik Library tab: in-app gallery, never Chrome/a website
    // (Zain PC: "Library kholo" opened a random site in Chrome).
    if (has(/\blibrary\b/) && has(/\b(kholo|khol do|open|dikhao|dikha do|show)\b/)
        && !has(/\b(chrome|browser|website|site|web|internet|google|online|public|school|university|college|nearest|near me|address|timing|hours|book|books)\b/))
        return R("chat", 0.96, "Kelik Library tab inside the app: sent + received images, no Chrome, no website");
    // Robot simulator commands.
    if (has(/\b(robot|avatar|simulator)\b/) || has(/\b(hath hilao|haath hilao|hath uthao|sar hilao|dance karo|live mere sath|live mere saath)\b/))
        return R("robot", 0.95, "robot/avatar command");
    // Games Kelik plays itself.
    if (has(/\b(2048|words of wonders|word game|lafzon wali game|favorite puzzles|jigsaw|tasveer wali puzzle)\b/) && has(/\b(khelo|khilao|play|band karo|stop)\b/))
        return R("game", 0.95, "game Kelik plays in its browser with its cursor");
    if (has(/\b(game khelo|game khilao)\b/))
        return R("game", 0.85, "play-a-game command");
    // Website build: details in chat, engine builds, no browser.
    if (has(/\b(website|web site|landing page|home ?page|online store|ecommerce site)\b/)
        && has(/\b(banao|bana do|bana|create|build|make|design|chahiye|chayea)\b/)
        && !has(/\b(search|google|open|kholo|dekho|check)\b/))
        return R("website-build", 0.95, "website create: details in chat, engine builds, Studio/browser does not open");
    if (has(/\b(gym|bakery|salon|restaurant|clinic|shop|driving school)\b/) && has(/\b(website|pages?|hero|pricing|timetable)\b/)
        && has(/\b(banao|bana|create|build|make|hon|ho)\b/))
        return R("website-build", 0.9, "business website brief with pages/sections");
    // Duplicate files on THIS PC + safe-delete advice (Zain PC
    // 3.20.76: "duplicate files dhoondo, internet par dekho konsi
    // delete karna safe hai" died generic): pc-terminal read-only
    // hash scan, backend search hidden, never deletes on advice.
    if (has(/\b(duplicate|duplicates|do do copies|ek jaisi files|same files|identical files)\b/)
        && has(/\b(file|files|document|documents|tasveer|photo|photos|downloads|desktop|pictures|pc|computer)\b/)
        && !has(/\b(google|youtube|website|browser|chrome)\b/))
        return R("pc-terminal", 0.94, "duplicate files on this PC: terminal hash-scans read-only, backend search stays hidden, nothing deleted without permission");
    // PC terminal: files, programs, system, disk, settings.
    if (has(/\b(file|files|folder|document|documents|downloads|desktop par|tasveer|tasveeren|photos?|pictures?)\b/)
        && has(/\b(dhundo|dhund|find|search|list|dikhao|show|delete|hatao|kitni|kitne|size|purani|old|largest|biggest|sab se bari|sabse bari|konsi|kaun si|which)\b/)
        && !has(/\b(google|youtube|website|browser|chrome)\b/))
        return R("pc-terminal", 0.92, "files on this PC: terminal behind, plain answer in UI");
    // Battery health/capacity on THIS PC: hidden backend search
    // learns how, terminal executes powercfg-class check — the
    // how-to query is NEVER typed into Windows search (Zain PC:
    // "Find how to check my Windows battery health report, do it
    // on my PC..." was typed into the taskbar search, stuck).
    if (has(/\bpowercfg\b/) && has(/\bbattery\b/)
        || (has(/\bbattery\b/) && has(/\b(health|capacity|report|design capacity|full charge|wear|kitni|kitna|check|batao|dekho|my|mera|mere|meri|pc|computer|laptop)\b/)
            && !(has(/\b(kya hai|kya hota|what is|how does|kyun|why)\b/)
                && !has(/\b(my|mera|mere|meri|pc|computer|capacity|health|report|check|batao)\b/))))
        return R("pc-terminal", 0.94, "battery health on this PC: hidden search learns how, terminal executes powercfg battery report, nothing typed into Windows search");
    if (has(/\b(disk|storage|hard disk|ram|memory|cpu|processor|battery|system info|computer slow|pc slow|space kitna|kitni jagah|free space)\b/))
        return R("pc-terminal", 0.92, "system/disk question about this PC");
    // Graphics/driver questions about THIS PC run in the hidden
    // terminal (dxdiag learned command) — never typed into the
    // Windows search bar (Zain PC: dxdiag searched, nothing ran).
    if (has(/\bdxdiag\b/)
        || (has(/\b(graphics card|gpu|display adapter|video controller)\b/)
            && has(/\b(driver|konsa|kaun sa|which|mera|mere|meri|my|pc|computer|installed|purana|old|version|date|kitna|hai)\b/))
        || (has(/\bdriver\b/) && has(/\b(graphics|gpu|purana|old|version|date|kitna)\b/)))
        return R("pc-terminal", 0.94, "graphics card/driver on this PC: terminal executes dxdiag-class command, backend search stays hidden");
    // Wi-Fi signal/channel on THIS PC: terminal executes the
    // learned netsh command, backend search stays hidden (Zain
    // PC: "Mere Wi-Fi ka signal kitna strong hai aur konsay
    // channel par hai, batao" died generic in chat/brain).
    // Knowledge/toggle/settings asks stay chat/PC-app routes.
    if (has(/\b(wi-?fi|wireless|wlan)\b/) && has(/\bpassword\b/))
        return R("pc-terminal", 0.94, "Wi-Fi password ask: terminal refuses passwords, never searched or typed");
    if (has(/\bnetsh\b/)
        || (has(/\b(wi-?fi|wireless|wlan)\b/)
            && has(/\b(signal|channel|ssid|strength|connected|connection|kitna|kitni|konsa|konsay|kaun sa|mera|mere|meri|my|batao|check|dekho|strong|weak|kamzor|hai)\b/)
            && !has(/\b(band karo|band kar do|turn off|turn on|on karo|off karo|connect karo|disconnect|kholo|open karo|settings|bhool|forgot|reset|change karo|badal do)\b/)
            && !(has(/\b(kya hai|kya hota|what is|kaise kaam|kese kaam|how does|how do|kyun|why)\b/)
                && !has(/\b(signal|channel|ssid|strength|mera|mere|meri|my)\b/))))
        return R("pc-terminal", 0.94, "Wi-Fi signal/channel on this PC: terminal executes netsh wlan, backend search stays hidden");
    if (has(/\bipconfig\b/)
        || (has(/\b(ip address|mera ip|my ip|ip konsa|ip kya hai)\b/) && !has(/\bpublic ip\b/)
            && !has(/\b(kya hota|what is|kaise kaam|how does)\b/)))
        return R("pc-terminal", 0.92, "this PC's IP address: terminal executes ipconfig-class command");
    // Startup apps on THIS PC + safe-to-turn-off advice (Zain
    // PC 3.20.77: "start automatically" listed RUNNING programs
    // instead): pc-terminal reads the startup list, backend
    // search hidden, nothing turned off on an advice ask.
    if (has(/\b(apps?|programs?|software)\b/)
        && has(/\b(startup|start automatically|starts automatically|start with windows|starts with windows|at startup|on startup|auto[- ]?start|khud start)\b/))
        return R("pc-terminal", 0.94, "startup apps on this PC: terminal reads the startup list (not running programs), backend search stays hidden, nothing turned off");
    if (has(/\b(konse|kaun se|which|running|chal rahe|chal rahay)\b.*\b(program|programs|apps?|process)\b/)
        || has(/\b(program|app)\b.*\b(band karo|close|kill|chal raha hai|running)\b/))
        return R("pc-terminal", 0.9, "programs on this PC");
    // Write/compose in a named editor (Zain PC 3.20.76 poem in
    // Notepad typed into Kelik): PC mouse/keyboard work in that
    // app window, focus-verified — never chat/brain typing.
    if (has(/\b(write|compose|create|type)\b/) && has(/\b(in|inside|into)\s+(the\s+|my\s+)?(notepad|wordpad|microsoft word|word|text editor)\b/))
        return R("pc-mouse", 0.94, "write in a named editor app: focus that window, verify, then type there");
    if (has(/\b(notepad|calculator|paint|word|excel|powerpoint|settings|file explorer|task manager|control panel|terminal|powershell|cmd)\b/)
        && has(/\b(kholo|open|launch|start|band karo|close|chalao)\b/))
        return R("pc-terminal", 0.92, "installed PC app/settings: terminal launches it");
    if (has(/\b(install|uninstall)\b.*\b(app|program|software)\b/) || has(/\b(software|app|program)\b.*\b(install|uninstall)\b/))
        return R("pc-terminal", 0.9, "install/uninstall is PC terminal work (permission first)");
    // Unused apps on THIS PC + online speed advice (Zain PC
    // 3.20.76 out-of-box prompt gave up): pc-terminal read-only
    // check, backend search hidden, never a close/uninstall.
    if (has(/\b(apps?|programs?|software)\b/)
        && (has(/\b(unused|not used|never used|use nahi|use nhi|istemaal nahi|chalai nahi|chalaya nahi|kholi nahi|last used)\b/)
            || (has(/\b(mahine|mahina|months?|saal|years?)\b/)
                && has(/\b(use|istemaal|chalai|chalaya|kholi|khola|open)\b/)
                && has(/\b(nahi|nhi|not|never)\b/))))
        return R("pc-terminal", 0.94, "unused apps on this PC: terminal reads installed apps + last-used evidence, backend search stays hidden, nothing disabled");
    if (has(/\b(brightness|roshni|screenshot|screen shot|installed apps|startup apps|printer|bluetooth devices|network adapters?|recycle bin|windows version|top processes|volume|awaz kam|awaz zyada)\b/)
        || (has(/\b(settings)\b/) && has(/\b(wifi|wi-fi|bluetooth|display|sound|apps|update|battery|privacy)\b/)))
        return R("pc-terminal", 0.93, "Windows capability intent: safe PC action/check, dangerous gated in pc-terminal");
    // Out-of-box PC check (Zain 2026-12-18): vague readiness/
    // health ask about THIS PC routes to pc-terminal; if the
    // classifier does not know the op, error recovery searches
    // backend, learns the safe method, executes, verifies.
    if (has(/\b(pc|computer|laptop|windows|system)\b/)
        && has(/\b(check karo|check kar|tayyar hai|ready hai|health check|theek hai ya nahi|support karta hai)\b/)
        && !has(/\b(kya hai|what is|kaise|how|kyun|why)\b/))
        return R("pc-terminal", 0.9, "unknown PC check: terminal, backend search learns safe method if needed");
    if (has(/\b(windows search|taskbar search|start menu)\b/))
        return R("pc-terminal", 0.85, "Windows search is PC work, not Google");
    // PC mouse: screen/desktop/icon clicks outside browser.
    if (has(/\b(desktop|screen par|screen pe|icon)\b/) && has(/\b(click|dabao|press|kholo|open)\b/)
        && !has(/\b(browser|chrome|youtube|website|page)\b/))
        return R("pc-mouse", 0.88, "desktop/screen icon: PC mouse");
    if (has(/\b(mouse|ursor|cursor)\b.*\b(hilao|move|le jao)\b/) && !has(/\b(browser|chrome|page|button)\b/))
        return R("pc-mouse", 0.8, "move the PC mouse");
    if (has(/\bopen\s+(google\s+)?chrome\b/) && has(/\b(chatgpt|claude|vercel|github|youtube|gmail|facebook|instagram)\b/))
        return R("chrome", 0.95, "open Chrome and use a named site: site opens in Chrome");
    // Chrome: Google/login/account/current tab/explicit Chrome.
    if (has(/\b(gmail|google drive|google calendar|google account|my account|mera account)\b/)
        && !has(/\b(kya hai|what is|kaise|how|kyun|why)\b/))
        return R("chrome", 0.93, "Google service/account work belongs in user's Chrome");
    if (has(/\b(sign ?in|log ?in|login|sign ?up|register)\b/) && has(/\b(google|gmail|facebook|account|website|site)\b/)
        && !has(/\b(kaise|kese|how|kyun|why|kya hota)\b/))
        return R("chrome", 0.9, "login/account work: Chrome, never Kelik Browser");
    if (has(/\b(current tab|is tab|isi tab|ye tab|same tab|jo page khula|khula hua page)\b/))
        return R("chrome", 0.92, "user named the current/open tab");
    if (has(/\bchrome\b/) && has(/\b(mein|main|pe|par|in|on|mere|meri|my)\b/)
        && !/^\s*(open|launch|start)\s+(google\s+)?chrome\s*$/.test(t.trim()))
        return R("chrome", 0.92, "Chrome named as the place for another action");
    if (/^\s*(open|launch|start)\s+(google\s+)?chrome\s*$/.test(t.trim())
        || /^\s*(google\s+)?chrome\s+(kholo|khol do|open karo)\s*$/.test(t.trim()))
        return R("chrome", 0.95, "explicit open Chrome itself");
    if (has(/\b(subscribe|unsubscribe)\b/) && !has(/\b(kaise|how|kyun|why|kya)\b/))
        return R(context.currentTab ? "chrome" : "kelik-browser", 0.85, "subscribe click on the open video page, never a search");
    // Continuous reels watch (Zain PC: "show me reels until i
    // stop you scroll after one video ends" on TikTok became a
    // generic click): browser feed loop, Chrome only when named.
    if (has(/\b(reels?|shorts|tik ?tok|videos?)\b/)
        && (has(/\b(until|till|jab tak|keep|continue|continuously|lagatar)\b/)
            || has(/\bafter (one|each|every|the) (video|reel|short)\b/)
            || has(/\b(video|reel) (ends|khatam)\b/))
        && has(/\b(show|watch|play|scroll\w*|chalao|dikhao|dekho|lagao|next|agla)\b/))
        return R(has(/\bchrome\b/) ? "chrome" : "kelik-browser", 0.94, "continuous reels watch loop: advance only when a video ends, until Stop");
    // Kelik Browser: public web, search, video, song, sites.
    if (has(/\b(youtube|song|gaana|gana|music|video|pasoori|chalao|lagao|play karo|sunao)\b/)
        && has(/\b(chalao|lagao|play|sunao|kholo|open|search|dhundo|badlo|change|next|dusra|agla)\b/))
        return R("kelik-browser", 0.92, "public video/song: Kelik Browser with visible cursor");
    if (has(/\b(search|google karo|dhundo|look up|find)\b/) && has(/\b(google|internet|web|online|website|price|prices|news|weather|mausam)\b/))
        return R("kelik-browser", 0.9, "public web search");
    if (has(/\b(https?:\/\/|www\.|\.com\b|\.co\.uk\b|\.org\b)/) && has(/\b(open|kholo|go|jao|check|dekho)\b/))
        return R("kelik-browser", 0.9, "named public website");
    if (has(/\b(form)\b/) && has(/\b(fill|bhar|bharo|submit)\b/))
        return R(has(/\bchrome\b/) ? "chrome" : "kelik-browser", 0.88, "web form fill");
    if (has(/\b(facebook|instagram|twitter|whatsapp web)\b/) && has(/\b(post|kholo|open|check|message)\b/))
        return R("chrome", 0.85, "logged-in social account: Chrome");
    // Chat: questions, explanations, talk. No browser opens.
    if (has(/\b(kya hai|kya hota|what is|what are|kaise|kese|how|kyun|why|samjhao|explain|batao|matlab|meaning|transfer learning|seekhna|clients chahiye|plan banao)\b/)
        || t.trim().endsWith("?"))
        return R("chat", 0.9, "question/explanation: answer in chat, no browser");
    if (has(/^\s*(hi|hello|hey|salam|assalam|kaise ho|kese ho|shukriya|thanks|thank you|theek hai|acha|ok|okay)\b/))
        return R("chat", 0.92, "conversation");
    // Truly ambiguous: bare open/do-it with no object.
    if (/^\s*(kholo|open karo|open|ye karo|ye kar do|kar do|karo|do it|chalao)\s*$/.test(t.trim()))
        return { surface: "chat", confidence: 0.35, reason: "no object named", ask: true,
            question: "Kya kholun Zain — browser, Chrome, ya PC ka koi program? / What shall I open — browser, Chrome, or a PC program?" };
    return { surface: "chat", confidence: 0.55, reason: "no clear action surface; answer in chat first", ask: false };
}
/** One-line log for host/task log (no raw secrets). */
export function routeLogLine(d) {
    return `route=${d.surface} confidence=${d.confidence.toFixed(2)} reason=${d.reason}${d.ask ? " ask=1" : ""}`;
}
//# sourceMappingURL=decision-router.js.map