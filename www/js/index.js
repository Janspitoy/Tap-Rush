let currentScreenId = 'main-menu-screen';
let crystalShopReturnScreen = '';
let currentShopTab = 'location';
let adProgress = {};
let banner;
let rewardedAd;
let interstitialAd;

// --- МЕНЕДЖЕР НАСТРОЕК ---
const settings = {
    music: true,
    sound: true,
    vibration: true,
    load: function() {
        const savedSettings = localStorage.getItem('gameSettings');
        if (savedSettings) {
            Object.assign(this, JSON.parse(savedSettings));
        }
    },
    save: function() {
        localStorage.setItem('gameSettings', JSON.stringify(this));
    }
};

// --- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ---
function vibrate(duration = 50) {
    if (settings.vibration && 'vibrate' in navigator) {
        navigator.vibrate(duration);
    }
}


// --- МЕНЕДЖЕР РЕКЛАМЫ И КРИСТАЛЛОВ ---
const adManager = {
    interstitialAdUnitId: 'ca-app-pub-4411114348896099/1525025888',
    lastInterstitialShowTime: 0,
    rewardContext: null,
    crystalsToDouble: 0,
    currentOffer: {
        id: null,
        required: 0,
        amount: 0
    },

    // --- НОВЫЕ ПАРАМЕТРЫ ДЛЯ ЗАМОРОЗКИ ---
    adViewLimit: 3, // Макс. просмотров
    adCooldownMinutes: 15, // Заморозка на 15 минут
    cooldownUpdateInterval: null, // ID таймера для обновления UI

    // --- НОВЫЕ ФУНКЦИИ ---
    getAdTimestamps: function() {
        const timestamps = JSON.parse(localStorage.getItem('adViewTimestamps') || '[]');
        const fifteenMinutesAgo = Date.now() - this.adCooldownMinutes * 60 * 1000;
        return timestamps.filter(ts => ts > fifteenMinutesAgo);
    },

    canWatchAd: function() {
        const timestamps = this.getAdTimestamps();
        if (timestamps.length < this.adViewLimit) {
            return { canWatch: true, timeLeft: null };
        }

        const oldestTimestamp = timestamps[0];
        const cooldownEnds = oldestTimestamp + this.adCooldownMinutes * 60 * 1000;
        const timeLeftMs = cooldownEnds - Date.now();

        const minutes = Math.floor((timeLeftMs / 1000 / 60) % 60).toString().padStart(2, '0');
        const seconds = Math.floor((timeLeftMs / 1000) % 60).toString().padStart(2, '0');

        return { canWatch: false, timeLeft: `${minutes}:${seconds}` };
    },

    recordAdView: function() {
        let timestamps = this.getAdTimestamps();
        timestamps.push(Date.now());
        localStorage.setItem('adViewTimestamps', JSON.stringify(timestamps));
    },
    // --- КОНЕЦ НОВЫХ ФУНКЦИЙ ---

    loadProgress: function() {
        const savedProgress = localStorage.getItem('adProgress');
        if (savedProgress) {
            adProgress = JSON.parse(savedProgress);
        }
    },
    saveProgress: function() {
        localStorage.setItem('adProgress', JSON.stringify(adProgress));
    },

    showRewardedAdForOffer: function(offerId, required, amount) {
        this.currentOffer = { id: offerId, required, amount };
        this.rewardContext = 'crystalOffer';
        if (window.cordova && rewardedAd && rewardedAd.isLoaded()) {
            rewardedAd.show();
        } else {
            console.log('Rewarded Ad не загружена (или работа в браузере). Награда выдана сразу.');
            this.processAdView();
        }
    },

    processAdView: function() {
        this.recordAdView(); // <-- Добавлено отслеживание
        if (!this.currentOffer.id) return;

        adProgress[this.currentOffer.id] = (adProgress[this.currentOffer.id] || 0) + 1;
        console.log(`Прогресс для ${this.currentOffer.id}: ${adProgress[this.currentOffer.id]}/${this.currentOffer.required}`);

        if (adProgress[this.currentOffer.id] >= this.currentOffer.required) {
            let totalCrystals = parseInt(localStorage.getItem('totalCrystals') || 0);
            totalCrystals += this.currentOffer.amount;
            localStorage.setItem('totalCrystals', totalCrystals);

            game.showFloatingText(`+${this.currentOffer.amount} Crystals!`, window.innerWidth / 2, window.innerHeight / 2);
            updateAllCrystalDisplays();

            adProgress[this.currentOffer.id] = 0;
            console.log(`Награда выдана, прогресс для ${this.currentOffer.id} сброшен.`);
        }

        this.saveProgress();
        this.renderCrystalShop();
        this.currentOffer = { id: null, required: 0, amount: 0 };
    },

    renderCrystalShop: function() {
        const status = this.canWatchAd();
        document.querySelectorAll('.get-crystals-btn').forEach(button => {
            const offerId = button.dataset.offerId;
            const required = parseInt(button.dataset.required, 10);
            const progress = adProgress[offerId] || 0;

            // Сначала определяем основной текст кнопки
            let originalText = '';
            if (progress > 0) {
                originalText = `Watch Ad (${progress}/${required})`;
            } else {
                originalText = `Watch ${required > 1 ? required + ' Ads' : 'Ad'}`;
            }

            button.classList.remove('frozen'); // Сбрасываем стиль

            if (status.canWatch) {
                // Если заморозки нет, просто ставим основной текст
                button.innerHTML = originalText;
            } else {
                // Если есть заморозка, добавляем класс
                button.classList.add('frozen');
                // И комбинируем основной текст с красным таймером
                button.innerHTML = `${originalText}<br><span class="cooldown-timer">${status.timeLeft}</span>`;
            }
        });
    },

    showInterstitialAd: function() {
        console.log("Попытка показать Interstitial Ad...");

        if (!window.cordova) {
            console.log("Работа в браузере. Interstitial Ad пропущена.");
            return;
        }

        const hasCompletedFirstSession = localStorage.getItem('hasCompletedFirstSession');
        if (hasCompletedFirstSession !== 'true') {
            console.log("Первая игровая сессия, реклама не будет показана.");
            return;
        }

        const now = Date.now();
        const timeSinceLastAd = now - this.lastInterstitialShowTime;
        if (timeSinceLastAd < 120000) {
            console.log(`Прошло недостаточно времени: ${Math.round(timeSinceLastAd / 1000)} сек. Реклама не будет показана.`);
            return;
        }

        if (interstitialAd && interstitialAd.isLoaded()) {
            console.log("Все условия выполнены, показываем рекламу.");
            interstitialAd.show();
            this.lastInterstitialShowTime = now;
        } else {
            console.log("Interstitial Ad не загружена.");
        }
    },

    showAdForDoubleCrystals: function(amount) {
        this.crystalsToDouble = amount;
        this.rewardContext = 'doubleCrystals';
        if (window.cordova && rewardedAd && rewardedAd.isLoaded()) {
            rewardedAd.show();
        } else {
            console.log('Rewarded Ad не загружена (или работа в браузере). Награда выдана сразу.');
            this.grantDoubleCrystalsReward();
        }
    },

    grantDoubleCrystalsReward: function() {
        if (this.crystalsToDouble > 0) {
            let totalCrystals = parseInt(localStorage.getItem('totalCrystals') || 0);
            totalCrystals += this.crystalsToDouble;
            localStorage.setItem('totalCrystals', totalCrystals);
            const crystalsSpan = document.getElementById('crystals-collected');
            const doubleButton = document.getElementById('double-crystals-button');
            if (crystalsSpan) animateCounter(crystalsSpan, this.crystalsToDouble * 2, 500);
            if (doubleButton) {
                doubleButton.disabled = true;
                doubleButton.style.display = 'none';
            }
            updateAllCrystalDisplays();
        }
        this.crystalsToDouble = 0;
    }
};

// --- МЕНЕДЖЕР МАГАЗИНА ---
const shopManager = {
    items: {
        loc_forest: { id: 'loc_forest', type: 'location', name: 'Forest', price: 0, preview: 'img/Backgrounds/forest_location.jpg' },
        loc_tropical: { id: 'loc_tropical', type: 'location', name: 'Tropical', price: 500, preview: 'img/Backgrounds/tropical_location.jpg' },
        // --- НОВЫЕ ЛОКАЦИИ ---
        loc_savannah: { id: 'loc_savannah', type: 'location', name: 'Savannah', price: 750, preview: 'img/Backgrounds/savannah_location.jpg' },
        loc_snowy: { id: 'loc_snowy', type: 'location', name: 'Snowy Peak', price: 1000, preview: 'img/Backgrounds/snowy_mountain_location.jpg' },
        loc_candy_town: { id: 'loc_candy_town', type: 'location', name: 'Candy Town', price: 1000, preview: 'img/Backgrounds/candy_town_location.jpg' },
        loc_ocean: { id: 'loc_ocean', type: 'location', name: 'Underwater', price: 1250, preview: 'img/Backgrounds/ocean_location.jpg' },
        loc_castle: { id: 'loc_castle', type: 'location', name: 'Castle', price: 1250, preview: 'img/Backgrounds/castle_location.jpg' },
        loc_cave: { id: 'loc_cave', type: 'location', name: 'Crystal Cave', price: 1500, preview: 'img/Backgrounds/cave_crystals_location.jpg' },
        loc_japan: { id: 'loc_japan', type: 'location', name: 'Japan', price: 1500, preview: 'img/Backgrounds/japan_location.jpg' },
        loc_polar: { id: 'loc_polar', type: 'location', name: 'Polar Night', price: 1750, preview: 'img/Backgrounds/polar_location.jpg' },
        loc_remains: { id: 'loc_remains', type: 'location', name: 'Remains', price: 1750, preview: 'img/Backgrounds/remains_location.jpg' },
        loc_vulcan: { id: 'loc_vulcan', type: 'location', name: 'Volcano', price: 1750, preview: 'img/Backgrounds/vulcan_location.jpg' },
        loc_space_station: { id: 'loc_space_station', type: 'location', name: 'Space Station', price: 2000, preview: 'img/Backgrounds/space_station_location.jpg' },
        loc_skyland: { id: 'loc_skyland', type: 'location', name: 'Sky Island', price: 2000, preview: 'img/Backgrounds/skyland_location.jpg' },
        loc_cyberpunk: { id: 'loc_cyberpunk', type: 'location', name: 'Cyberpunk', price: 2500, preview: 'img/Backgrounds/cyber_punk_location.jpg' },
        loc_haunted_mansion: { id: 'loc_haunted_mansion', type: 'location', name: 'Haunted Mansion', price: 2500, preview: 'img/Backgrounds/haunted_mansion_location.jpg' },
        loc_steam_city: { id: 'loc_steam_city', type: 'location', name: 'Steam City', price: 2750, preview: 'img/Backgrounds/steam_city_location.jpg' },
        // --- КОНЕЦ НОВЫХ ЛОКАЦИЙ ---
        music_classic: { id: 'music_classic', type: 'music', name: 'Classic', price: 0, src: 'audio/music/classic_music.mp3' },
        music_upbeat: { id: 'music_upbeat', type: 'music', name: 'Upbeat', price: 250, src: 'audio/music/upbeat_music.mp3' },
        music_funny: { id: 'music_funny', type: 'music', name: 'Funny', price: 500, src: 'audio/music/funny_music.mp3' },
        music_tropical: { id: 'music_tropical', type: 'music', name: 'Tropical', price: 750, src: 'audio/music/tropical.mp3' },
        music_retro: { id: 'music_retro', type: 'music', name: 'Retro', price: 1000, src: 'audio/music/retro.mp3' },
    },
    inventory: {
        unlockedLocations: ['loc_forest'],
        unlockedMusic: ['music_classic'],
        activeLocation: 'loc_forest',
        activeMusic: 'music_classic',
    },

    load: function() {
        const savedInventory = localStorage.getItem('playerInventory');
        if (savedInventory) {
            this.inventory = JSON.parse(savedInventory);
        }
    },
    save: function() {
        localStorage.setItem('playerInventory', JSON.stringify(this.inventory));
    },

    buyItem: function(itemId) {
        const item = this.items[itemId];
        let totalCrystals = parseInt(localStorage.getItem('totalCrystals') || 0);

        if (totalCrystals >= item.price) {
            totalCrystals -= item.price;
            localStorage.setItem('totalCrystals', totalCrystals);

            if (item.type === 'location') {
                this.inventory.unlockedLocations.push(itemId);
            } else if (item.type === 'music') {
                this.inventory.unlockedMusic.push(itemId);
            }
            this.save();
            updateAllCrystalDisplays();
            this.render(item.type);

            // FIREBASE ANALYTICS: Логируем покупку
            if (window.FirebasePlugin) {
                window.FirebasePlugin.logEvent("spend_virtual_currency", {
                    item_name: item.name,
                    virtual_currency_name: "crystals",
                    value: item.price
                });
            }
            return true;
        } else {
            console.log("Not enough crystals!");
            return false;
        }
    },

    setActiveItem: function(itemId) {
        const item = this.items[itemId];
        if (item.type === 'location') {
            this.inventory.activeLocation = itemId;
        } else if (item.type === 'music') {
            this.inventory.activeMusic = itemId;
        }
        this.save();
        updateGameAppearance();
    },

    render: function(type = 'location') { /* Эта функция была восстановлена до предыдущей рабочей версии */
        currentShopTab = type;
        const container = document.getElementById('shop-items-container');
        container.innerHTML = '';
        const totalCrystals = parseInt(localStorage.getItem('totalCrystals') || 0);
        Object.values(this.items).filter(item => item.type === type).sort((a, b) => {
            const isAUnlocked = (a.type === 'location') ? this.inventory.unlockedLocations.includes(a.id) : this.inventory.unlockedMusic.includes(a.id);
            const isBUnlocked = (b.type === 'location') ? this.inventory.unlockedLocations.includes(b.id) : this.inventory.unlockedMusic.includes(b.id);
            if (isAUnlocked && !isBUnlocked) return -1; if (!isAUnlocked && isBUnlocked) return 1;
            return a.price - b.price;
        }).forEach(item => {
            const isUnlocked = item.type === 'location' ? this.inventory.unlockedLocations.includes(item.id) : this.inventory.unlockedMusic.includes(item.id);
            const isActive = item.type === 'location' ? this.inventory.activeLocation === item.id : this.inventory.activeMusic === item.id;
            const itemElement = document.createElement('div');
            itemElement.className = 'shop-item';
            if (!isUnlocked) itemElement.classList.add('locked');
            if (isActive) itemElement.classList.add('active');
            const preview = document.createElement('div');
            preview.className = 'shop-item-preview';
            if (item.type === 'music') {
                preview.classList.add('music');
                const playButton = document.createElement('button');
                playButton.className = 'play-pause-icon';
                if (audioManager.currentPreviewId === item.id && !audioManager.previewMusic.paused) playButton.classList.add('playing');
                playButton.onclick = (e) => { e.stopPropagation(); audioManager.togglePreview(item.id, playButton); };
                preview.appendChild(playButton);
            } else {
                 preview.style.backgroundImage = `url('${item.preview}')`;
            }
            const name = document.createElement('div');
            name.className = 'shop-item-name';
            name.textContent = item.name;
            const button = document.createElement('button');
            button.className = 'shop-item-button';
            if (isUnlocked) {
                if (isActive) {
                    button.classList.add('selected-button');
                    button.textContent = 'Selected';
                    button.disabled = true;
                } else {
                    button.classList.add('select-button');
                    button.textContent = 'Select';
                    button.onclick = () => {
                        audioManager.playClick();
                        this.setActiveItem(item.id);
                        this.render(type); // Перерисовываем магазин
                    };
                }
            } else {
                button.classList.add('buy-button');
                button.innerHTML = `${item.price} <img src="img/Assets/crystal.png" style="width:12px; vertical-align:middle;">`;
                if (totalCrystals < item.price) button.disabled = true;
                button.onclick = () => { audioManager.playClick(); this.buyItem(item.id); };
            }
            itemElement.appendChild(preview);
            itemElement.appendChild(name);
            itemElement.appendChild(button);
            container.appendChild(itemElement);
        });
    }
};

// --- МЕНЕДЖЕР КОЛЛЕКЦИЙ ---
const collectionsManager = {
    renderLocations: function() {
        const container = document.getElementById('location-collections-items-container');
        container.innerHTML = '';
        Object.values(shopManager.items).filter(item => item.type === 'location' && shopManager.inventory.unlockedLocations.includes(item.id))
            .sort((a, b) => a.price - b.price)
            .forEach(item => this._renderItem(item, container));
    },
    renderMusic: function() {
        const container = document.getElementById('music-collections-items-container');
        container.innerHTML = '';
        Object.values(shopManager.items).filter(item => item.type === 'music' && shopManager.inventory.unlockedMusic.includes(item.id))
            .sort((a, b) => a.price - b.price)
            .forEach(item => this._renderItem(item, container));
    },
    _renderItem: function(item, container) { // Общая функция для отрисовки предмета в коллекции
        const isActive = item.type === 'location' ? shopManager.inventory.activeLocation === item.id : shopManager.inventory.activeMusic === item.id;
        const itemElement = document.createElement('div');
        itemElement.className = 'shop-item';
        if (isActive) itemElement.classList.add('active');
        const preview = document.createElement('div');
        preview.className = 'shop-item-preview';
        if (item.type === 'music') {
            preview.classList.add('music');
            const playButton = document.createElement('button');
            playButton.className = 'play-pause-icon';
            if (audioManager.currentPreviewId === item.id && !audioManager.previewMusic.paused) playButton.classList.add('playing');
            playButton.onclick = (e) => { e.stopPropagation(); audioManager.togglePreview(item.id, playButton); };
            preview.appendChild(playButton);
        } else {
            preview.style.backgroundImage = `url('${item.preview}')`;
        }
        const name = document.createElement('div');
        name.className = 'shop-item-name';
        name.textContent = item.name;
        const button = document.createElement('button');
        button.className = 'shop-item-button';
        if (isActive) {
            button.classList.add('selected-button');
            button.textContent = 'Selected';
            button.disabled = true;
        } else {
            button.classList.add('select-button');
            button.textContent = 'Select';
            button.onclick = () => {
                audioManager.playClick();
                shopManager.setActiveItem(item.id);
                if (item.type === 'location') this.renderLocations(); else this.renderMusic();
            };
        }
        itemElement.appendChild(preview);
        itemElement.appendChild(name);
        itemElement.appendChild(button);
        container.appendChild(itemElement);
    }
};

// --- МЕНЕДЖЕР АУДИО ---
const audioManager = {
    music: new Audio(),
    previewMusic: new Audio(),
    currentPreviewId: null,
    activePreviewButton: null,
    clickSound: new Audio('audio/sounds/btn_click.wav'),
    gameOverSound: new Audio('audio/sounds/game_over.mp3'),

    init: function() {
        this.music.loop = true;
        this.loadActiveMusic();
    },
    loadActiveMusic: function() {
        const activeMusicId = shopManager.inventory.activeMusic;
        const activeMusic = shopManager.items[activeMusicId];
        if (activeMusic && this.music.src !== window.location.origin + '/' + activeMusic.src) {
             this.music.src = activeMusic.src;
        }
    },
    playMusic: function() {
        this.loadActiveMusic();
        if (settings.music) this.music.play().catch(e => console.log("Music play failed", e));
    },
    pauseMusic: function() {
        this.music.pause();
    },
    stopMusic: function() {
        this.music.pause();
        this.music.currentTime = 0;
        this.resetMusicSpeed();
    },
    togglePreview: function(itemId, buttonElement) {
        const item = shopManager.items[itemId];
        if (!item) return;

        if (this.activePreviewButton && this.activePreviewButton !== buttonElement) {
            this.activePreviewButton.classList.remove('playing');
        }
        this.activePreviewButton = buttonElement;

        if (this.currentPreviewId === itemId && !this.previewMusic.paused) {
            this.previewMusic.pause();
            buttonElement.classList.remove('playing');
        } else {
            this.previewMusic.src = item.src;
            this.previewMusic.play().catch(e => console.error("Preview failed", e));
            this.currentPreviewId = itemId;
            buttonElement.classList.add('playing');
        }

        this.previewMusic.onended = () => {
            if (this.activePreviewButton) {
                this.activePreviewButton.classList.remove('playing');
            }
            this.currentPreviewId = null;
            this.activePreviewButton = null;
        };
    },
    stopPreview: function() {
        if (!this.previewMusic.paused) {
            this.previewMusic.pause();
            this.previewMusic.currentTime = 0;
        }
        if (this.activePreviewButton) {
            this.activePreviewButton.classList.remove('playing');
        }
        this.currentPreviewId = null;
        this.activePreviewButton = null;
    },
    playClick: function() {
        if (settings.sound) {
            this.clickSound.currentTime = 0;
            this.clickSound.play().catch(e => console.log("Sound play failed", e));
        }
    },
    playGameOver: function() {
        if (settings.sound) {
            this.gameOverSound.currentTime = 0;
            this.gameOverSound.play().catch(e => console.log("Game Over sound play failed", e));
        }
    },
    setMusicSpeed: function(rate) {
        if (settings.music) {
            this.music.playbackRate = rate;
        }
    },
    resetMusicSpeed: function() {
        this.music.playbackRate = 1.0;
    }
};

// --- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ --- (vibrate уже была здесь, теперь она глобальная)
function showScreen(screenId) {
    if (currentScreenId === 'shop-screen' && screenId !== 'shop-screen') {
        audioManager.stopPreview();
    }
    const screens = document.querySelectorAll('.screen');
    const activeScreen = document.getElementById(screenId);

    if (!activeScreen || !activeScreen.classList.contains('overlay')) {
        screens.forEach(screen => screen.classList.remove('active'));
    }

    if (activeScreen) {
        activeScreen.classList.add('active');
        if (!activeScreen.classList.contains('overlay')) {
            currentScreenId = screenId;
        }
    }

    // FIREBASE ANALYTICS: Устанавливаем имя экрана и логируем его просмотр
    if (window.FirebasePlugin) {
        window.FirebasePlugin.setScreenName(screenId);
        window.FirebasePlugin.logEvent("screen_view", {
            screen_name: screenId
        });
    }
}

function updateAllCrystalDisplays() {
    const totalCrystals = localStorage.getItem('totalCrystals') || 0;
    document.getElementById('main-menu-crystals').textContent = totalCrystals;
    document.getElementById('shop-crystals').textContent = totalCrystals;
}

function updateGameAppearance() {
    const activeLocationId = shopManager.inventory.activeLocation;
    const activeLocation = shopManager.items[activeLocationId];
    if (activeLocation) {
        document.body.style.backgroundImage = `url('${activeLocation.preview}')`;
    }
}

function updateMainMenuStats() {
    const highScore = localStorage.getItem('highScore') || 0;
    document.getElementById('main-menu-highscore').textContent = highScore;
    updateAllCrystalDisplays();
}

function animateCounter(element, endValue, duration) {
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const currentValue = Math.floor(progress * endValue);
        element.textContent = currentValue;
        if (progress < 1) {
            window.requestAnimationFrame(step);
        } else {
            element.textContent = endValue;
            element.classList.add('counted-in');
            setTimeout(() => element.classList.remove('counted-in'), 500);
        }
    };
    window.requestAnimationFrame(step);
}

// --- ИГРОВАЯ ЛОГИКА ---
const game = {
    score: 0,
    lives: 3,
    crystalsCollected: 0,
    crystalsSpawnedThisGame: 0,
    maxCrystalsPerGame: 0,
    mode: null,
    timer: 60,
    timerInterval: null,
    crystalSpawnTimers: [],
    buttonTimeoutDuration: 1500,
    minButtonTimeout: 450,
    maxButtonTimeout: 900,
    buttonDisappearTimers: [],
    activeButtons: 0,
    isMultipleSpawnQueued: false,
    multipleSpawnTimer: null,
    isPaused: false,
    fallSpeed: 150,
    spawnInterval: null,
    difficultyInterval: null, // Add this line
    gameLoop: null,
    isGameOver: false,

    // Переменная для хранения привязанного обработчика
    boundMissedClickHandler: null,

    prepareGame: function(mode) {
        this.resetState();
        this.mode = mode;

        // FIREBASE ANALYTICS: Логируем начало игры с выбранным режимом
        if (window.FirebasePlugin) {
            window.FirebasePlugin.logEvent("level_start", {
                level_name: mode
            });
        }

        const timerContainer = document.getElementById('timer-container');
        const livesContainer = document.getElementById('lives-container');

        const gameArea = document.getElementById('game-area');
        gameArea.innerHTML = '<div id="red-line"></div>';
        const redLine = document.getElementById('red-line');

        if (mode === 'falling') {
            livesContainer.style.display = 'flex';
            timerContainer.style.display = 'none';
            redLine.style.display = 'block';
            this.updateLivesDisplay();
        } else if (mode === 'time-attack') {
            this.timer = 60;
            timerContainer.style.display = 'flex';
            livesContainer.style.display = 'none';
            redLine.style.display = 'none';
            this.updateTimerDisplay();
        } else if (mode === 'endless') {
            this.lives = 3;
            timerContainer.style.display = 'none';
            livesContainer.style.display = 'flex';
            redLine.style.display = 'none';
            this.updateLivesDisplay();
        }

        const startButton = document.createElement('button');
        startButton.id = 'start-game-trigger-button';
        startButton.className = 'game-button';
        startButton.innerHTML = `<img src="img/Assets/start_button.png" alt="Start" style="width: 150px;">`;
        startButton.style.position = 'absolute';
        startButton.style.top = '50%';
        startButton.style.left = '50%';
        startButton.style.transform = 'translate(-50%, -50%)';
        startButton.style.zIndex = '100';
        startButton.addEventListener('click', (event) => {
            event.stopPropagation();
            this.start(this.mode);
        }, { once: true });

        gameArea.appendChild(startButton);
        showScreen('game-screen');
    },

    start: function(mode) {
        this.isPaused = false;
        this.isGameOver = false;

        const startButton = document.getElementById('start-game-trigger-button');
        if (startButton) startButton.remove();

        audioManager.playMusic();
        this.scheduleCrystalSpawns();

        const gameArea = document.getElementById('game-area');

        // --- ИЗМЕНЕННАЯ ЛОГИКА ДЛЯ РЕЖИМА FALLING ---
        if (mode === 'falling') {
            this.fallSpeed = 300;
            this.spawnFallingButton();
            this.spawnInterval = setInterval(() => this.spawnFallingButton(), 800);
            this.gameLoop = setInterval(() => this.updateButtonPositions(), 16);
            // This is the new timer for difficulty
            this.difficultyInterval = setInterval(() => this.updateDifficulty(), 1000);
            this.scheduleCrystalSpawns();

            this.boundMissedClickHandler = (event) => {
                const targetClasses = event.target.className;
                if (!targetClasses.includes('falling-button') && !targetClasses.includes('crystal-item')) {
                    this.loseLife();
                }
            };
            gameArea.addEventListener('click', this.boundMissedClickHandler);
        }
        // --- СУЩЕСТВУЮЩАЯ ЛОГИКА ДЛЯ ДРУГИХ РЕЖИМОВ ---
        else if (mode === 'time-attack') {
            this.timerInterval = setInterval(() => this.updateTimer(), 1000);
            this.spawnClickButton(1);
        } else if (mode === 'endless') {
            this.buttonTimeoutDuration = this.maxButtonTimeout;
            this.scheduleMultipleSpawn();
            this.triggerNextSpawn();
            this.boundMissedClickHandler = (event) => {
                if (!event.target.classList.contains('click-button') && !event.target.classList.contains('crystal-item')) {
                    this.loseLife();
                }
            };
            gameArea.addEventListener('click', this.boundMissedClickHandler);
        }
    },

    spawnFallingButton: function() {
        const button = document.createElement('div');
        button.className = 'falling-button appearing';

        const gameArea = document.getElementById('game-area');
        const columns = 4;
        const columnWidth = gameArea.clientWidth / columns;
        const column = Math.floor(Math.random() * columns);
        const leftPosition = column * columnWidth + (columnWidth - 80) / 2;

        button.style.left = `${leftPosition}px`;
        button.style.top = `0px`;

        button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (this.isPaused || this.isGameOver) return;
            vibrate(); // <-- ВИБРАЦИЯ
            audioManager.playClick();
            this.score += 10;
            document.getElementById('score').textContent = this.score;
            button.classList.add('disappearing');
            button.addEventListener('animationend', () => button.remove(), { once: true });
        });

        gameArea.appendChild(button);
    },

    updateButtonPositions: function() {
        const redLineY = document.getElementById('red-line').offsetTop;
        const buttons = document.querySelectorAll('.falling-button:not(.disappearing)');
        const delta = this.fallSpeed * (16 / 1000);

        buttons.forEach(button => {
            const currentTop = parseFloat(button.style.top);
            button.style.top = `${currentTop + delta}px`;

            if (button.offsetTop + button.clientHeight >= redLineY) {
                this.loseLife();
                button.remove();
            }
        });

    },

    updateDifficulty: function() {
        if (this.mode !== 'falling') return;
        this.fallSpeed += 5;
        this.fallSpeed = Math.min(this.fallSpeed, 1200);

        const progress = (this.fallSpeed - 150) / (1200 - 150);
        const musicRate = 1.0 + progress * 0.75;
        audioManager.setMusicSpeed(musicRate);

        clearInterval(this.spawnInterval);
        this.spawnInterval = setInterval(() => this.spawnFallingButton(), 1000 - (this.fallSpeed - 150) / 2);
    },

    resetState: function() {
        clearInterval(this.timerInterval);
        clearInterval(this.spawnInterval);
        clearInterval(this.difficultyInterval); // Add this line
        clearInterval(this.gameLoop);
        clearTimeout(this.multipleSpawnTimer);
        this.crystalSpawnTimers.forEach(timerId => clearTimeout(timerId));
        this.buttonDisappearTimers.forEach(timer => clearTimeout(timer.id));
        this.crystalSpawnTimers = [];
        this.buttonDisappearTimers = [];
        this.score = 0;
        this.lives = 3;
        this.crystalsCollected = 0;
        this.crystalsSpawnedThisGame = 0;
        this.maxCrystalsPerGame = Math.floor(Math.random() * 2) + 2;
        this.activeButtons = 0;
        this.isMultipleSpawnQueued = false;
        this.isPaused = false;
        this.isGameOver = false;

        const gameArea = document.getElementById('game-area');
        if (this.boundMissedClickHandler) {
            gameArea.removeEventListener('click', this.boundMissedClickHandler);
            this.boundMissedClickHandler = null;
        }

        gameArea.innerHTML = '<div id="red-line"></div>';
        document.getElementById('score').textContent = this.score;
        document.getElementById('game-area').classList.remove('paused');
        audioManager.resetMusicSpeed();
    },

    quitToMainMenu: function() {
        this.isPaused = false;
        this.mode = null;
        this.resetState();
        audioManager.stopMusic();
        updateMainMenuStats();
        showScreen('main-menu-screen');
    },

    pause: function() {
        if (this.isPaused) return;
        this.isPaused = true;
        document.getElementById('game-area').classList.add('paused');
        clearInterval(this.spawnInterval);
        clearInterval(this.difficultyInterval); // Add this line
        clearInterval(this.gameLoop);
        if (this.mode === 'time-attack') {
            clearInterval(this.timerInterval);
        }
        audioManager.pauseMusic();
        showScreen('pause-screen');
    },

    resume: function() {
        if (!this.isPaused) return;
        this.isPaused = false;
        document.getElementById('game-area').classList.remove('paused');

        showScreen('game-screen');

        if (this.mode === 'falling') {
            // Логика для режима "Падение" (уже исправлена)
            let currentSpawnDuration = 1500 - (this.fallSpeed - 150) / 2;
            currentSpawnDuration = Math.max(currentSpawnDuration, 400);

            this.spawnInterval = setInterval(() => this.spawnFallingButton(), currentSpawnDuration);
            this.gameLoop = setInterval(() => this.updateButtonPositions(), 16);
            this.difficultyInterval = setInterval(() => this.updateDifficulty(), 2000);

        } else if (this.mode === 'endless') {
            this.gameLoop = setInterval(() => this.checkButtonTimeouts(), 16);

        } else if (this.mode === 'time-attack') {
            this.timerInterval = setInterval(() => this.updateTimer(), 1000);
        }

        audioManager.playMusic();
    },

    loseLife: function() {
        if (this.lives <= 0 || this.isGameOver || (this.mode !== 'endless' && this.mode !== 'falling')) return;
        vibrate(150); // <-- УСИЛЕННАЯ ВИБРАЦИЯ
        this.lives--;
        this.updateLivesDisplay();
        if (this.lives <= 0) this.end();
    },

    updateTimer: function() {
        this.timer--;
        this.updateTimerDisplay();
        if (this.timer <= 0) {
            this.end();
        }
    },

    updateTimerDisplay: function() {
        const minutes = Math.floor(this.timer / 60).toString().padStart(2, '0');
        const seconds = (this.timer % 60).toString().padStart(2, '0');
        document.getElementById('timer').textContent = `${minutes}:${seconds}`;
    },

    updateLivesDisplay: function() {
        const livesContainer = document.getElementById('lives-container');
        livesContainer.innerHTML = '';
        for (let i = 0; i < 3; i++) {
            const heart = document.createElement('img');
            heart.src = i < this.lives ? 'img/Assets/heart_icon.png' : 'img/Assets/broken_heart_icon.png';
            heart.classList.add('life-icon');
            livesContainer.appendChild(heart);
        }
    },

    spawnClickButton: function(count = 1) {
        if (this.lives <= 0 || this.isGameOver) return;

        for (let i = 0; i < count; i++) {
            const button = document.createElement('div');
            button.className = 'click-button';
            button.classList.add('appearing');

            this.setNonOverlappingPosition(button, 110, 110);
            this.activeButtons++;

            const timerData = { id: null, element: button, startTime: Date.now(), duration: this.buttonTimeoutDuration, remaining: 0 };

            const disappearCallback = () => {
                if (this.isPaused || this.isGameOver) return;
                timerData.element.classList.add('disappearing');
                timerData.element.addEventListener('animationend', () => {
                    if (timerData.element.parentNode) {
                        timerData.element.remove();
                    }
                    this.activeButtons--;
                    this.buttonDisappearTimers = this.buttonDisappearTimers.filter(t => t !== timerData);
                    if (this.activeButtons === 0 && this.lives > 0 && !this.isGameOver) {
                        this.triggerNextSpawn();
                    }
                }, { once: true });
            };

            timerData.id = setTimeout(disappearCallback, timerData.duration);
            this.buttonDisappearTimers.push(timerData);

            button.addEventListener('click', (event) => {
                if (this.isGameOver) return;
                event.stopPropagation();
                vibrate(); // <-- ВИБРАЦИЯ
                clearTimeout(timerData.id);
                this.buttonDisappearTimers = this.buttonDisappearTimers.filter(t => t !== timerData);
                this.activeButtons--;
                audioManager.playClick();
                this.score += 10;
                document.getElementById('score').textContent = this.score;

                button.remove();

                if (this.mode === 'endless') {
                    this.increaseDifficulty();
                    if (this.activeButtons === 0) {
                        this.triggerNextSpawn();
                    }
                } else {
                    this.spawnClickButton(1);
                }
            });

            document.getElementById('game-area').appendChild(button);
        }
    },

    checkButtonTimeouts: function() {
        if (this.isPaused || this.isGameOver) return;
        const now = Date.now();
        this.buttonDisappearTimers = this.buttonDisappearTimers.filter(timerData => {
            if (now - timerData.startTime > timerData.duration) {
                timerData.element.remove();
                this.activeButtons--;
                this.loseLife();
                if (this.mode === 'endless' && this.activeButtons === 0) {
                    this.triggerNextSpawn();
                }
                return false;
            }
            return true;
        });
    },

    scheduleMultipleSpawn: function() {
        clearTimeout(this.multipleSpawnTimer);
        const randomInterval = Math.random() * 5000 + 15000;
        this.multipleSpawnTimer = setTimeout(() => {
            this.isMultipleSpawnQueued = true;
        }, randomInterval);
    },

    triggerNextSpawn: function() {
        if (this.lives <= 0) return;
        if (this.isMultipleSpawnQueued) {
            this.isMultipleSpawnQueued = false;
            this.spawnClickButton(2);
            this.scheduleMultipleSpawn();
        } else {
            this.spawnClickButton(1);
        }
    },

    scheduleCrystalSpawns: function() {
        for (let i = 0; i < this.maxCrystalsPerGame; i++) {
            let randomDelay;
            const spawnWindowStart = 15000;
            const spawnWindowEnd = (this.mode === 'time-attack') ? 40000 : 30000;
            const baseDelay = (this.mode === 'endless') ? spawnWindowStart + (i * 20000) : spawnWindowStart;
            randomDelay = baseDelay + Math.random() * spawnWindowEnd;
            const timerId = setTimeout(() => {
                const isGameActive = (this.mode === 'time-attack' && this.timer > 0) || (this.mode === 'endless' && this.lives > 0) || this.mode === 'falling';
                if (isGameActive && !this.isPaused) {
                    this.spawnCrystal();
                }
            }, randomDelay);
            this.crystalSpawnTimers.push(timerId);
        }
    },

    increaseDifficulty: function() {
        if (this.mode !== 'endless') return;
        if (this.buttonTimeoutDuration > this.minButtonTimeout) {
            this.buttonTimeoutDuration -= 25;
        }
        const progress = (this.maxButtonTimeout - this.buttonTimeoutDuration) / (this.maxButtonTimeout - this.minButtonTimeout);
        const musicRate = 1.0 + progress * 0.5;
        audioManager.setMusicSpeed(musicRate);
    },

    spawnCrystal: function() {
        if (this.crystalsSpawnedThisGame >= this.maxCrystalsPerGame) return;
        this.crystalsSpawnedThisGame++;
        const gameArea = document.getElementById('game-area');
        const crystal = document.createElement('div');
        crystal.className = 'crystal-item';
        const crystalValue = Math.floor(Math.random() * 12) + 1;
        this.setPositionRandomly(crystal, 60, 60);
        const crystalTimeout = setTimeout(() => crystal.remove(), 2000);
        crystal.addEventListener('click', (event) => {
            event.stopPropagation();
            clearTimeout(crystalTimeout);
            this.crystalsCollected += crystalValue;
            this.showFloatingText(`+${crystalValue} Crystals!`, event.clientX, event.clientY);
            crystal.remove();
        });
        gameArea.appendChild(crystal);
    },

    showFloatingText: function(text, x, y) {
        const floatingText = document.createElement('span');
        floatingText.className = 'floating-text';
        floatingText.textContent = text;
        document.body.appendChild(floatingText);
        floatingText.style.left = `${x - floatingText.offsetWidth / 2}px`;
        floatingText.style.top = `${y - floatingText.offsetHeight / 2}px`;
        setTimeout(() => floatingText.remove(), 1500);
    },

    setNonOverlappingPosition: function(element, width, height) {
        const gameArea = document.getElementById('game-area');
        const maxX = gameArea.clientWidth - width;
        const maxY = gameArea.clientHeight - height;
        const existingButtons = document.querySelectorAll('.click-button');
        let attempts = 0;
        let isOverlapping;
        do {
            isOverlapping = false;
            const newLeft = Math.floor(Math.random() * maxX);
            const newTop = Math.floor(Math.random() * maxY);
            const newRect = { left: newLeft, top: newTop, right: newLeft + width, bottom: newTop + height };
            for (const existingBtn of existingButtons) {
                const existingRect = { left: parseInt(existingBtn.style.left, 10), top: parseInt(existingBtn.style.top, 10), right: parseInt(existingBtn.style.left, 10) + width, bottom: parseInt(existingBtn.style.top, 10) + height };
                if (newRect.left < existingRect.right + 10 && newRect.right > existingRect.left - 10 && newRect.top < existingRect.bottom + 10 && newRect.bottom > existingRect.top - 10) {
                    isOverlapping = true;
                    break;
                }
            }
            if (!isOverlapping) {
                element.style.left = `${newLeft}px`;
                element.style.top = `${newTop}px`;
            }
            attempts++;
        } while (isOverlapping && attempts < 50);
        if (isOverlapping) {
            this.setPositionRandomly(element, width, height);
        }
    },

    setPositionRandomly: function(element, width, height) {
        const gameArea = document.getElementById('game-area');
        const maxX = gameArea.clientWidth - width;
        const maxY = gameArea.clientHeight - height;
        element.style.left = `${Math.floor(Math.random() * maxX)}px`;
        element.style.top = `${Math.floor(Math.random() * maxY)}px`;
    },

end: function() {
        if(window.cordova) {
            localStorage.setItem('hasCompletedFirstSession', 'true');
            setTimeout(() => {
                adManager.showInterstitialAd();
            }, 1500);
        }

        const finalScore = this.score;
        const crystalsCollected = this.crystalsCollected;
        const currentMode = this.mode;

        this.isGameOver = true;
        audioManager.stopMusic();
        audioManager.playGameOver();
        let totalCrystals = parseInt(localStorage.getItem('totalCrystals') || 0);
        totalCrystals += this.crystalsCollected;
        localStorage.setItem('totalCrystals', totalCrystals);

        // FIREBASE ANALYTICS: Логируем окончание игры и результат
        if (window.FirebasePlugin) {
            window.FirebasePlugin.logEvent("post_score", {
                score: finalScore,
                level_name: currentMode,
                crystals: crystalsCollected
            });
        }

        this.resetState();
        setTimeout(() => {
            const redLine = document.getElementById('red-line');
            if (redLine) {
                redLine.style.display = 'none';
            }
            const gameOverScreen = document.getElementById('game-over-screen');
            const finalScoreSpan = document.getElementById('final-score');
            const highScoreSpan = document.getElementById('high-score');
            const crystalsSpan = document.getElementById('crystals-collected');
            const doubleButton = document.getElementById('double-crystals-button');
            const tryAgainButton = document.getElementById('try-again-button');
            const modalContent = gameOverScreen.querySelector('.modal-content');

            // --- НАЧАЛО ИЗМЕНЕНИЙ ---
            const gameOverTitle = document.getElementById('game-over-title'); // Находим заголовок по ID
            const highScoreHudItem = highScoreSpan.parentElement;
            let highScore = localStorage.getItem('highScore') || 0;

            if (finalScore > highScore) {
                // Если новый рекорд
                highScore = finalScore;
                localStorage.setItem('highScore', highScore);
                modalContent.classList.add('new-record-achieved');
                highScoreHudItem.classList.add('new-record-highlight');
                gameOverTitle.style.display = 'none'; // Скрываем "Game Over"
            } else {
                // Если просто проигрыш
                modalContent.classList.remove('new-record-achieved');
                highScoreHudItem.classList.remove('new-record-highlight');
                gameOverTitle.style.display = 'block'; // Показываем "Game Over"
            }
            // --- КОНЕЦ ИЗМЕНЕНИЙ ---

            doubleButton.style.display = crystalsCollected > 0 ? 'block' : 'none';
            doubleButton.disabled = true;

            const doubleButtonClickHandler = () => {
                adManager.showAdForDoubleCrystals(crystalsCollected);
            };

            const newDoubleButton = doubleButton.cloneNode(true);
            doubleButton.parentNode.replaceChild(newDoubleButton, doubleButton);
            newDoubleButton.addEventListener('click', doubleButtonClickHandler);

            const animationDuration = 800;
            animateCounter(finalScoreSpan, finalScore, animationDuration);
            animateCounter(highScoreSpan, highScore, animationDuration);
            animateCounter(crystalsSpan, crystalsCollected, animationDuration);

            setTimeout(() => {
                tryAgainButton.disabled = false;
                document.getElementById('game-over-main-menu-button').disabled = false;
                if (crystalsCollected > 0) {
                    const latestDoubleButton = document.getElementById('double-crystals-button');
                    if (latestDoubleButton) latestDoubleButton.disabled = false;
                }
            }, animationDuration);

            showScreen('game-over-screen');
        }, 300);
    }
};

// --- ИНИЦИАЛИЗАЦИЯ ПРИЛОЖЕНИЯ ---
function onDeviceReady() {
    console.log('Device is ready');
    settings.load();
    shopManager.load();
    adManager.loadProgress();
    audioManager.init();
    updateGameAppearance();
    showScreen('main-menu-screen');
    updateMainMenuStats();

    if (window.cordova) {
        document.addEventListener('pause', () => {
            if (currentScreenId === 'game-screen' && !game.isPaused) {
                game.pause();
            }
            audioManager.stopPreview();
        }, false);
    }

    // Глобальный клик для всех кнопок
    document.querySelectorAll('button:not(#double-crystals-button)').forEach(button => {
        button.addEventListener('click', () => {
            vibrate(); // <-- ВИБРАЦИЯ НА ВСЕ КНОПКИ
            audioManager.playClick();
        });
    });

    // --- НАСТРОЙКИ ---
    const musicToggle = document.getElementById('music-toggle');
    const soundToggle = document.getElementById('sound-toggle');
    const vibrationToggle = document.getElementById('vibration-toggle');
    function updateSettingsToggles() {
        musicToggle.checked = settings.music;
        soundToggle.checked = settings.sound;
        vibrationToggle.checked = settings.vibration;
    }
    document.querySelectorAll('#settings-button, .nav-settings-button').forEach(btn => btn.addEventListener('click', () => {
        updateSettingsToggles();
        showScreen('settings-screen');
    }));
    document.getElementById('save-settings-button').addEventListener('click', () => {
        settings.music = musicToggle.checked;
        settings.sound = soundToggle.checked;
        settings.vibration = vibrationToggle.checked;
        settings.save();
        if (!settings.music) audioManager.stopMusic();
        showScreen('main-menu-screen');
    });

    // --- ОБЩАЯ НАВИГАЦИЯ (КНОПКИ "НАЗАД") ---
    document.getElementById('settings-back-button').addEventListener('click', () => showScreen('main-menu-screen'));
    document.querySelectorAll('.back-button:not(#settings-back-button):not(#crystal-shop-back-button)').forEach(button => {
        button.addEventListener('click', () => showScreen(button.dataset.target));
    });
    document.getElementById('play-button').addEventListener('click', () => showScreen('mode-selection-screen'));

    // --- МАГАЗИН (ЕДИНЫЙ ЭКРАН С ВКЛАДКАМИ) ---
    const shopButtons = document.querySelectorAll('#shop-button, .nav-shop-button');
    shopButtons.forEach(button => {
        button.addEventListener('click', () => {
            updateAllCrystalDisplays();
            shopManager.render('location');
            document.getElementById('show-locations-btn').classList.add('active');
            document.getElementById('show-music-btn').classList.remove('active');
            showScreen('shop-screen');
        });
    });
    document.getElementById('show-locations-btn').addEventListener('click', (e) => {
        audioManager.stopPreview();
        shopManager.render('location');
        e.target.classList.add('active');
        document.getElementById('show-music-btn').classList.remove('active');
    });
    document.getElementById('show-music-btn').addEventListener('click', (e) => {
        audioManager.stopPreview();
        shopManager.render('music');
        e.target.classList.add('active');
        document.getElementById('show-locations-btn').classList.remove('active');
    });

    // --- КОЛЛЕКЦИИ (РАЗДЕЛЬНЫЕ ЭКРАНЫ) ---
    document.getElementById('location-collection-button').addEventListener('click', () => {
        collectionsManager.renderLocations();
        showScreen('location-collections-screen');
    });
    document.getElementById('music-collection-button').addEventListener('click', () => {
        collectionsManager.renderMusic();
        showScreen('music-collections-screen');
    });
    document.getElementById('info-button').addEventListener('click', () => {
        collectionsManager.renderLocations();
        showScreen('location-collections-screen');
    });
    document.querySelectorAll('.nav-info-button').forEach(button => {
        button.addEventListener('click', () => {
            collectionsManager.renderLocations();
            showScreen('location-collections-screen');
        });
    });

    // --- МАГАЗИН КРИСТАЛЛОВ ---
    document.querySelectorAll('.open-crystal-shop').forEach(button => {
        button.addEventListener('click', () => {
            crystalShopReturnScreen = currentScreenId;
            adManager.renderCrystalShop();
            // Запускаем таймер обновления UI при открытии магазина
            adManager.cooldownUpdateInterval = setInterval(() => adManager.renderCrystalShop(), 1000);
            showScreen('crystal-shop-screen');
        });
    });

    document.getElementById('crystal-shop-back-button').addEventListener('click', () => {
        // Останавливаем таймер обновления UI при выходе
        clearInterval(adManager.cooldownUpdateInterval);
        showScreen(crystalShopReturnScreen || 'main-menu-screen');
    });

    document.querySelectorAll('.get-crystals-btn').forEach(button => {
        button.addEventListener('click', (event) => { // Добавляем event
            const status = adManager.canWatchAd();
            if (status.canWatch) {
                const offerId = button.dataset.offerId;
                const amount = parseInt(button.dataset.amount, 10);
                const required = parseInt(button.dataset.required, 10);
                adManager.showRewardedAdForOffer(offerId, required, amount);
            } else {
                // Показываем всплывающее сообщение
                game.showFloatingText(`WILL BE ABLE IN: ${status.timeLeft}`, event.clientX, event.clientY);
            }
        });
    });

    // --- ИГРОВЫЕ ДЕЙСТВИЯ ---
    document.getElementById('time-attack-button').addEventListener('click', () => game.prepareGame('time-attack'));
    document.getElementById('endless-button').addEventListener('click', () => game.prepareGame('endless'));
    document.getElementById('falling-button').addEventListener('click', () => game.prepareGame('falling'));
    document.getElementById('pause-button').addEventListener('click', () => game.pause());
    document.getElementById('resume-button').addEventListener('click', () => game.resume());
    const restartFunction = () => { if (game.mode) game.prepareGame(game.mode); else game.quitToMainMenu(); };
    document.getElementById('restart-button').addEventListener('click', restartFunction);
    document.getElementById('try-again-button').addEventListener('click', () => game.prepareGame(game.mode));
    document.getElementById('pause-main-menu-button').addEventListener('click', () => game.quitToMainMenu());
    document.getElementById('game-over-main-menu-button').addEventListener('click', () => game.quitToMainMenu());

    // --- КОНЕЦ БЛОКА ДЛЯ ЗАМЕНЫ ---

}

// --- НОВЫЙ БЛОК ДЛЯ FIREBASE ---
// Вспомогательная функция, чтобы callback'и плагина работали с async/await
function callPluginMethod(plugin, method, args = [], timeout = 5000) {
  return new Promise((resolve, reject) => {
    if (!plugin || typeof plugin[method] !== 'function') {
      return reject(new Error(`${method} not available`));
    }
    let finished = false;
    const timer = setTimeout(() => {
      if (!finished) { finished = true; reject(new Error(`${method} timeout after ${timeout} ms`)); }
    }, timeout);

    try {
      const cbArgs = args.slice();
      cbArgs.push((res) => { if (!finished) { finished = true; clearTimeout(timer); resolve(res); }});
      cbArgs.push((err) => { if (!finished) { finished = true; clearTimeout(timer); reject(err); }});

      const maybe = plugin[method].apply(plugin, cbArgs);
      if (maybe && typeof maybe.then === 'function') {
        maybe.then(res => { if (!finished) { finished = true; clearTimeout(timer); resolve(res); }})
             .catch(err => { if (!finished) { finished = true; clearTimeout(timer); reject(err); }});
      }
    } catch (e) {
      if (!finished) { finished = true; clearTimeout(timer); reject(e); }
    }
  });
}

async function initializeFirebase() {
  const Firebase = (typeof window !== 'undefined' && window.FirebasePlugin) ? window.FirebasePlugin : null;
  if (!Firebase) {
    console.log("Firebase plugin not found. Skipping initialization.");
    return;
  }
  console.log("Initializing Firebase (safe mode, with timeouts)...");
  try { await callPluginMethod(Firebase, 'setAnalyticsCollectionEnabled', [true], 5000); console.log("Firebase Analytics enabled."); }
  catch(e){ console.warn("setAnalyticsCollectionEnabled:", e && e.message ? e.message : e); }
  try { await callPluginMethod(Firebase, 'logEvent', ['app_start', {}], 5000); console.log("Logged 'app_start'."); }
  catch(e){ console.warn("logEvent:", e && e.message ? e.message : e); }
  try { await callPluginMethod(Firebase, 'grantPermission', [true], 5000); console.log("grantPermission called."); }
  catch(e){ console.warn("grantPermission:", e && e.message ? e.message : e); }
  try { const token = await callPluginMethod(Firebase, 'getToken', [], 7000); console.log("FCM Token:", token); }
  catch(e){ console.warn("getToken:", e && e.message ? e.message : e); }
  try {
    if (typeof Firebase.onMessageReceived === 'function') {
      Firebase.onMessageReceived(
        (msg) => { console.log("FCM message:", msg); window.dispatchEvent(new CustomEvent('app:fcm-message',{detail:msg})); },
        (err) => { console.error("onMessageReceived error:", err); }
      );
      console.log("onMessageReceived listener registered.");
    } else {
      console.log("onMessageReceived not available.");
    }
  } catch (e) { console.warn("onMessageReceived registration failed:", e); }
  console.log("Firebase init finished.");
}

// --- ЗАПУСК ПРИЛОЖЕНИЯ ---
async function startApp() {
  if (window.cordova) {
    console.log("Обнаружена среда Cordova. Инициализация AdMob и Firebase.");

    // Инициализация сервисов в фоновом режиме, не дожидаясь их завершения
    const firebaseInitPromise = initializeFirebase();
    const admobInitPromise = (async () => {
        try {
            await admob.start();
            admob.BannerAd.config({
                backgroundColor: 'rgba(0,0,0,0.8)',
                marginTop: 0,
                marginBottom: 0
            });
            banner = new admob.BannerAd({
                adUnitId: 'ca-app-pub-4411114348896099/3571824471',
                position: 'bottom',
                offset: 0
            });
            await banner.show();

            rewardedAd = new admob.RewardedAd({ adUnitId: 'ca-app-pub-4411114348896099/2368206405' });
            rewardedAd.on('reward', (reward) => {
                if (adManager.rewardContext === 'crystalOffer') { adManager.processAdView(); }
                else if (adManager.rewardContext === 'doubleCrystals') { adManager.grantDoubleCrystalsReward(); }
                adManager.rewardContext = null;
            });
            rewardedAd.on('dismiss', () => { rewardedAd.load(); });
            await rewardedAd.load();

            interstitialAd = new admob.InterstitialAd({ adUnitId: adManager.interstitialAdUnitId });
            await interstitialAd.load();
        } catch (e) {
            console.error("Ошибка при инициализации AdMob:", e);
        }
    })();

    // UI-изменения и обработчики событий, которые не требуют ожидания
    const style = document.createElement('style');
    style.textContent = `
        #game-area {
            padding-bottom: 60px !important;
        }
        .screen:not(#game-screen) {
            padding-bottom: 60px !important;
        }
    `;
    document.head.appendChild(style);

    document.addEventListener('admob.ad.dismiss', async (event) => {
        if (event.ad instanceof admob.InterstitialAd) {
            await interstitialAd.load();
        }
    });

    // onDeviceReady должен вызваться в конце — чтобы UI не зависал.
    try { onDeviceReady(); } catch (e) { console.error('onDeviceReady error:', e); }

  } else {
    console.log("Работа в браузере. Инициализация AdMob и Firebase пропущена.");
    window.admob = {
      start: async () => {},
      BannerAd: class { constructor() {} async show() {} },
      RewardedAd: class { constructor() {} on() {} async load() {} isLoaded() { return true; } show() {} },
      InterstitialAd: class { constructor() {} on() {} async load() {} isLoaded() { return true; } show() {} }
    };
    onDeviceReady();
  }
}

// This is the correct, optimized launch block
if (window.cordova) {
    document.addEventListener('deviceready', startApp, false);
} else {
    startApp();
}