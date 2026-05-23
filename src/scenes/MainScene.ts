import Phaser from "phaser";
import { io, Socket } from "socket.io-client";

// ---------------------------------------------------------------------------
// Backend URL — reads from Vite environment variable at build time.
//
// HOW TO SET THIS:
//   Local dev:  create a file called .env.local in your frontend root and add:
//               VITE_BACKEND_URL=http://localhost:3000
//
//   Vercel:     go to your Vercel project → Settings → Environment Variables
//               add:  VITE_BACKEND_URL = https://your-render-app.onrender.com
//
// The fallback ("") makes Socket.io connect to the same origin — safe locally.
// ---------------------------------------------------------------------------
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL as string || "";

export default class MainScene extends Phaser.Scene {
  socket!: Socket;
  myRole: "p1" | "p2" | null = null;
  roomId = "default-room";

  fighter!: Phaser.GameObjects.Sprite;
  enemy!: Phaser.GameObjects.Sprite;

  playerHealthBar!: Phaser.GameObjects.Graphics;
  enemyHealthBar!: Phaser.GameObjects.Graphics;

  // Display values only — actual HP always comes from the server
  playerHealth = 100;
  enemyHealth = 100;

  displayedPlayerHealth = 100;
  displayedEnemyHealth = 100;

  gameEnded = false;
  combo = 0;
  rageReady = false;
  dodgeReady = false;
  dodgeKey = "";
  battleStarted = false;

  readyText!: Phaser.GameObjects.Text;
  fightText!: Phaser.GameObjects.Text;
  comboText!: Phaser.GameObjects.Text;
  rageText!: Phaser.GameObjects.Text;
  dodgeText!: Phaser.GameObjects.Text;
  wordText!: Phaser.GameObjects.Text;
  typedText!: Phaser.GameObjects.Text;

  currentWord = "";
  typedWord = "";

  words = [
    "FIGHT", "POWER", "RUSH", "BLOCK", "COMBO",
    "PUNCH", "ATTACK", "DODGE", "SHADOW", "STRIKE",
  ];

  hitSound!: Phaser.Sound.BaseSound;
  uppercutSound!: Phaser.Sound.BaseSound;
  enemyHitSound!: Phaser.Sound.BaseSound;
  koSound!: Phaser.Sound.BaseSound;
  bgMusic!: Phaser.Sound.BaseSound;

  constructor() {
    super("MainScene");
  }

  preload() {
    this.load.audio("hit", "/audio/hit.wav");
    this.load.audio("uppercut", "/audio/uppercut.wav");
    this.load.audio("enemyHit", "/audio/enemy-hit.wav");
    this.load.audio("ko", "/audio/ko.wav");
    this.load.audio("bgm", "/audio/bgm.mp3");

    for (let i = 0; i <= 9; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`idle${i}`, `/fighters/Idle/__Boxing04_Idle_${n}.png`);
    }
    for (let i = 0; i <= 5; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`rightPunch${i}`, `/fighters/PunchRight/__Boxing04_PunchRight_${n}.png`);
    }
    for (let i = 0; i <= 5; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`leftPunch${i}`, `/fighters/PunchLeft/__Boxing04_PunchLeft_${n}.png`);
    }
    for (let i = 0; i <= 6; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`uppercut${i}`, `/fighters/PunchUp/__Boxing04_PunchUp_${n}.png`);
    }
    for (let i = 0; i <= 7; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`playerHurt${i}`, `/fighters/Hurt/__Boxing04_Hurt_${n}.png`);
    }
    for (let i = 0; i <= 9; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`playerKO${i}`, `/fighters/KO/__Boxing04_KO_${n}.png`);
    }
    for (let i = 0; i <= 9; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`enemyIdle${i}`, `/fighters/Enemy/Idle/__Boxer2_Idle_${n}.png`);
    }
    for (let i = 0; i <= 7; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`enemyPunch${i}`, `/fighters/Enemy/3-Punch/1-JabRight/__Boxer2_Punch1_${n}.png`);
    }
    for (let i = 0; i <= 7; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`enemyHurt${i}`, `/fighters/Enemy/5-Hurt/1-Hurt/__Boxer2_Hurt1_${n}.png`);
    }
    for (let i = 0; i <= 7; i++) {
      const n = String(i).padStart(3, "0");
      this.load.image(`enemyKO${i}`, `/fighters/Enemy/6-KO/__Boxer2_KO_${n}.png`);
    }
    for (let i = 0; i <= 5; i++) {
      this.load.image(`spark${i}`, `/effects/spark${i}.png`);
    }
    this.load.image("arena", "/backgrounds/boxing-ring.png");
  }

  hitStop(duration = 60) {
    this.anims.pauseAll();
    this.time.delayedCall(duration, () => { this.anims.resumeAll(); });
  }

  punchZoom(strength = 1.05) {
    this.cameras.main.zoomTo(strength, 80);
    this.time.delayedCall(140, () => { this.cameras.main.zoomTo(1, 180); });
  }

  createFloatingDamage(x: number, y: number, text: string, color = "#ff4444") {
    const damage = this.add.text(x, y, text, {
      fontSize: "42px",
      fontStyle: "bold",
      color,
      stroke: "#000000",
      strokeThickness: 8,
    }).setOrigin(0.5);

    damage.setScale(0.5);

    this.tweens.add({
      targets: damage,
      y: y - 90,
      alpha: 0,
      scale: 1.3,
      angle: Phaser.Math.Between(-12, 12),
      duration: 900,
      ease: "Back.Out",
      onComplete: () => { damage.destroy(); }
    });
  }

  createHitEffect(x: number, y: number) {
    const spark = this.add.sprite(x, y, "spark0");
    spark.setScale(3);
    spark.setBlendMode(Phaser.BlendModes.ADD);
    spark.play("sparkAnim");

    this.tweens.add({
      targets: spark,
      scaleX: 5,
      scaleY: 5,
      alpha: 0,
      duration: 450,
      ease: "Power2",
      onComplete: () => { spark.destroy(); }
    });
  }

  drawHealthBars() {
    this.playerHealthBar.clear();
    this.enemyHealthBar.clear();

    this.playerHealthBar.fillStyle(0x000000);
    this.playerHealthBar.fillRoundedRect(38, 28, 324, 34, 8);
    this.playerHealthBar.fillStyle(0x00ff66);
    this.playerHealthBar.fillRoundedRect(42, 32, this.displayedPlayerHealth * 3.16, 26, 6);

    this.enemyHealthBar.fillStyle(0x000000);
    this.enemyHealthBar.fillRoundedRect(438, 28, 324, 34, 8);
    this.enemyHealthBar.fillStyle(0xff3131);
    this.enemyHealthBar.fillRoundedRect(442, 32, this.displayedEnemyHealth * 3.16, 26, 6);
  }

  update() {
    this.displayedPlayerHealth = Phaser.Math.Linear(this.displayedPlayerHealth, this.playerHealth, 0.15);
    this.displayedEnemyHealth = Phaser.Math.Linear(this.displayedEnemyHealth, this.enemyHealth, 0.15);
    this.drawHealthBars();
  }

  // Maps server's { p1, p2 } health to this client's "my side" vs "enemy side"
  syncHealth(serverHealth: { p1: number; p2: number }) {
    if (!this.myRole) return;
    const opponentRole = this.myRole === "p1" ? "p2" : "p1";
    this.playerHealth = serverHealth[this.myRole];
    this.enemyHealth = serverHealth[opponentRole];
  }

  activateRageMode() {
    if (!this.rageReady || this.gameEnded || !this.battleStarted) return;
    this.rageReady = false;
    this.rageText.setText("");
    this.socket.emit("wordCompleted", { roomId: this.roomId, role: this.myRole, isUltimate: true });
  }

  create() {
    const urlParams = new URLSearchParams(window.location.search);
    this.roomId = urlParams.get("room") || "room_" + Math.random().toString(36).substring(2, 7);

    if (!urlParams.get("room")) {
      window.history.pushState({}, "", `?room=${this.roomId}`);
    }

    // -------------------------------------------------------------------
    // Socket connection with explicit transport order.
    //
    // Why transports matter on Render:
    //   Render's infrastructure proxies HTTP traffic. WebSocket upgrades
    //   sometimes get dropped on the first attempt. Listing "websocket"
    //   first means Socket.io tries it immediately; if it fails it falls
    //   back to "polling" automatically, then upgrades to WebSocket once
    //   the connection is stable. Without this explicit list, Socket.io
    //   defaults to polling-only on some environments.
    //
    // reconnectionAttempts / reconnectionDelay:
    //   Render's free tier spins down after 15 min of inactivity and takes
    //   ~10 s to cold-start. These options let the client wait and retry
    //   instead of failing immediately.
    // -------------------------------------------------------------------
    this.socket = io(BACKEND_URL, {
      transports: ["websocket", "polling"],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
    });

    this.socket.on("connect_error", (err) => {
      console.warn("Socket connection error:", err.message);
    });

    this.hitSound = this.sound.add("hit");
    this.uppercutSound = this.sound.add("uppercut");
    this.enemyHitSound = this.sound.add("enemyHit");
    this.koSound = this.sound.add("ko");
    this.bgMusic = this.sound.add("bgm", { loop: true, volume: 0.4 });
    this.bgMusic.play();

    const arena = this.add.image(400, 300, "arena");
    arena.setDisplaySize(800, 600);
    arena.setTint(0xffd6a3);

    this.readyText = this.add.text(400, 220, "READY?", {
      fontSize: "80px", color: "#ffffff", fontStyle: "bold", stroke: "#000000", strokeThickness: 10,
    }).setOrigin(0.5).setAlpha(0);

    this.fightText = this.add.text(400, 220, "FIGHT!", {
      fontSize: "100px", color: "#ff3131", fontStyle: "bold", stroke: "#000000", strokeThickness: 12,
    }).setOrigin(0.5).setAlpha(0);

    this.wordText = this.add.text(400, 120, "WAITING FOR ENEMY...", {
      fontSize: "36px", color: "#ffffff", fontStyle: "bold", stroke: "#000000", strokeThickness: 8,
    }).setOrigin(0.5);

    this.typedText = this.add.text(400, 185, "", {
      fontSize: "40px", color: "#00ffee", fontStyle: "bold", stroke: "#000000", strokeThickness: 6,
    }).setOrigin(0.5);

    this.comboText = this.add.text(400, 210, "", {
      fontSize: "34px", color: "#ffd700", fontStyle: "bold", stroke: "#000000", strokeThickness: 7,
    }).setOrigin(0.5);

    this.rageText = this.add.text(400, 80, "", {
      fontSize: "36px", color: "#ff0000", fontStyle: "bold", stroke: "#000000", strokeThickness: 7,
    }).setOrigin(0.5);

    this.dodgeText = this.add.text(400, 145, "", {
      fontSize: "42px", color: "#00ffff", fontStyle: "bold", stroke: "#000000", strokeThickness: 8,
    }).setOrigin(0.5);

    this.typedText.setAlpha(0);
    this.comboText.setAlpha(0);

    this.anims.create({ key: "idle", frames: Array.from({ length: 10 }, (_, i) => ({ key: `idle${i}` })), frameRate: 8, repeat: -1 });
    this.anims.create({ key: "rightPunch", frames: Array.from({ length: 6 }, (_, i) => ({ key: `rightPunch${i}` })), frameRate: 14 });
    this.anims.create({ key: "leftPunch", frames: Array.from({ length: 6 }, (_, i) => ({ key: `leftPunch${i}` })), frameRate: 14 });
    this.anims.create({ key: "uppercut", frames: Array.from({ length: 7 }, (_, i) => ({ key: `uppercut${i}` })), frameRate: 14 });
    this.anims.create({ key: "playerHurt", frames: Array.from({ length: 8 }, (_, i) => ({ key: `playerHurt${i}` })), frameRate: 14 });
    this.anims.create({ key: "playerKO", frames: Array.from({ length: 10 }, (_, i) => ({ key: `playerKO${i}` })), frameRate: 10 });
    this.anims.create({ key: "enemyIdle", frames: Array.from({ length: 10 }, (_, i) => ({ key: `enemyIdle${i}` })), frameRate: 8, repeat: -1 });
    this.anims.create({ key: "enemyPunch", frames: Array.from({ length: 8 }, (_, i) => ({ key: `enemyPunch${i}` })), frameRate: 14 });
    this.anims.create({ key: "enemyHurt", frames: Array.from({ length: 8 }, (_, i) => ({ key: `enemyHurt${i}` })), frameRate: 14 });
    this.anims.create({ key: "enemyKO", frames: Array.from({ length: 8 }, (_, i) => ({ key: `enemyKO${i}` })), frameRate: 10 });
    this.anims.create({ key: "sparkAnim", frames: Array.from({ length: 6 }, (_, i) => ({ key: `spark${i}` })), frameRate: 12 });

    this.fighter = this.add.sprite(305, 295, "idle0").setScale(0.46);
    this.fighter.play("idle");

    this.enemy = this.add.sprite(485, 305, "enemyIdle0").setScale(0.25);
    this.enemy.play("enemyIdle");

    this.playerHealthBar = this.add.graphics();
    this.enemyHealthBar = this.add.graphics();
    this.drawHealthBars();

    this.setupMultiplayerNetwork();

    this.input.keyboard?.on("keydown-SPACE", () => {
      this.activateRageMode();
    });

    this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
      if (!this.battleStarted || this.gameEnded) return;

      if (this.dodgeReady) {
        let pressed = "";
        if (event.key === "Shift") pressed = "SHIFT";
        if (event.key === "ArrowLeft") pressed = "LEFT";
        if (event.key === "ArrowRight") pressed = "RIGHT";
        if (event.key === "ArrowUp") pressed = "UP";
        if (event.key === "ArrowDown") pressed = "DOWN";

        if (pressed === this.dodgeKey) {
          this.dodgeReady = false;
          this.dodgeText.setText("PERFECT DODGE").setColor("#00ff99");

          this.cameras.main.flash(120, 100, 255, 255);
          this.cameras.main.shake(200, 0.008);
          this.time.timeScale = 0.5;
          this.time.delayedCall(220, () => { this.time.timeScale = 1; });

          this.tweens.add({
            targets: this.fighter,
            x: this.fighter.x - 45,
            duration: 120,
            yoyo: true,
            ease: "Power2",
          });

          this.createFloatingDamage(400, 190, "DODGED", "#00ffff");
          this.time.delayedCall(500, () => { this.dodgeText.setText(""); });

          this.socket.emit("playerDodged", { roomId: this.roomId, role: this.myRole });
          return;
        }
      }

      if (/^[a-zA-Z]$/.test(event.key)) {
        this.typedWord += event.key.toUpperCase();
        this.typedText.setText(this.typedWord);

        if (this.typedWord === this.currentWord) {
          this.combo++;

          if (this.combo >= 4 && !this.rageReady) {
            this.rageReady = true;
            this.rageText.setText("PRESS SPACE");
            this.tweens.add({
              targets: this.rageText, alpha: 0.2, duration: 300, yoyo: true, repeat: -1,
            });
          }

          if (this.combo >= 2) {
            this.comboText.setText(`COMBO x${this.combo}`);
          }

          this.socket.emit("wordCompleted", {
            roomId: this.roomId,
            role: this.myRole,
            comboCount: this.combo
          });

          this.typedWord = "";
          this.typedText.setText("");
        }

        if (!this.currentWord.startsWith(this.typedWord)) {
          this.typedWord = "";
          this.typedText.setText("");
          this.combo = 0;
          this.comboText.setText("");
        }
      }
    });
  }

  setupMultiplayerNetwork() {
    this.socket.emit("joinRoom", this.roomId);

    this.socket.on("assignedRole", (role: "p1" | "p2") => {
      this.myRole = role;
      console.log(`Joined as ${role === "p1" ? "Player 1 (Left Boxer)" : "Player 2 (Right Boxer)"}`);
    });

    this.socket.on("startMatch", (data: { currentWord: string }) => {
      this.currentWord = data.currentWord;
      this.wordText.setText(this.currentWord).setFontSize(54);

      this.cameras.main.zoom = 1.3;
      this.time.delayedCall(300, () => {
        this.readyText.setAlpha(1).setScale(0.2);
        this.tweens.add({ targets: this.readyText, scale: 1, duration: 500, ease: "Back.Out" });
        this.cameras.main.zoomTo(1, 1200);

        this.time.delayedCall(1500, () => {
          this.readyText.setAlpha(0);
          this.fightText.setAlpha(1).setScale(0.2);
          this.tweens.add({ targets: this.fightText, scale: 1, duration: 300, ease: "Back.Out" });
          this.cameras.main.flash(180, 255, 255, 255);
          this.cameras.main.shake(250, 0.01);

          this.typedText.setAlpha(1);
          this.comboText.setAlpha(1);
          this.battleStarted = true;

          this.time.delayedCall(800, () => { this.fightText.setAlpha(0); });
        });
      });
    });

    this.socket.on("playerAttacked", (data: {
      attacker: "p1" | "p2";
      victim: "p1" | "p2";
      nextWord: string;
      isUltimate: boolean;
      comboCount: number;
      damage: number;
      health: { p1: number; p2: number };
    }) => {
      this.currentWord = data.nextWord;
      this.wordText.setText(this.currentWord);

      this.syncHealth(data.health);

      const iMadeThisHit = data.attacker === this.myRole;
      const attackAnim = data.isUltimate || data.comboCount >= 3 ? "uppercut"
        : data.comboCount === 2 ? "leftPunch"
        : "rightPunch";

      if (iMadeThisHit) {
        if (data.isUltimate) {
          this.cameras.main.flash(350, 255, 80, 80);
          this.cameras.main.shake(900, 0.03);
          this.uppercutSound.play();
        } else if (attackAnim === "uppercut") {
          this.uppercutSound.play();
        } else {
          this.hitSound.play();
        }

        this.hitStop(60);
        this.punchZoom(1.05);
        this.fighter.play(attackAnim);
        this.enemy.play("enemyHurt");
        this.createHitEffect(425, 250);
        this.createFloatingDamage(425, 210, `-${data.damage}`, data.isUltimate ? "#ff0000" : "#ffd700");
      } else {
        this.enemyHitSound.play();
        this.hitStop(40);

        this.enemy.play("enemyPunch");
        this.fighter.play("playerHurt");
        this.createHitEffect(390, 270);
        this.createFloatingDamage(390, 230, `-${data.damage}`, "#ff2222");
        this.cameras.main.flash(120, 255, 60, 60, false);

        this.combo = 0;
        this.comboText.setText("");
      }
    });

    this.socket.on("dodgeSuccess", (data: { dodger: "p1" | "p2"; health: { p1: number; p2: number } }) => {
      this.syncHealth(data.health);

      if (data.dodger === this.myRole) {
        this.dodgeReady = false;
        this.dodgeText.setText("");
      } else {
        this.dodgeText.setText("");
        this.tweens.add({
          targets: this.enemy,
          x: this.enemy.x + 30,
          duration: 100,
          yoyo: true,
          ease: "Power2",
        });
        this.createFloatingDamage(450, 200, "BLOCKED", "#00ffff");
      }
    });

    this.socket.on("dodgeFailed", (data: { damage: number; health: { p1: number; p2: number } }) => {
      this.dodgeReady = false;
      this.dodgeText.setText("");

      this.syncHealth(data.health);

      this.enemyHitSound.play();
      this.enemy.play("enemyPunch");
      this.fighter.play("playerHurt");
      this.hitStop(40);
      this.createHitEffect(390, 270);
      this.createFloatingDamage(390, 230, `-${data.damage}`, "#ff2222");

      this.combo = 0;
      this.comboText.setText("");
    });

    this.socket.on("gameOver", (data: { winner: "p1" | "p2" | "draw"; health: { p1: number; p2: number } }) => {
      if (this.gameEnded) return;
      this.gameEnded = true;

      this.syncHealth(data.health);
      this.comboText.setText("");
      this.koSound.play();

      const iWon = data.winner === this.myRole;
      const isDraw = data.winner === "draw";

      if (iWon) {
        this.enemy.play("enemyKO");
        this.cameras.main.shake(1200, 0.04);
        this.cameras.main.flash(300, 255, 255, 255);
        this.add.text(400, 220, "YOU WIN!", {
          fontSize: "56px", color: "#ffd700", fontStyle: "bold", stroke: "#000000", strokeThickness: 10,
        }).setOrigin(0.5);
      } else if (isDraw) {
        this.cameras.main.shake(800, 0.02);
        this.add.text(400, 220, "DRAW!", {
          fontSize: "56px", color: "#ffffff", fontStyle: "bold", stroke: "#000000", strokeThickness: 10,
        }).setOrigin(0.5);
      } else {
        this.fighter.play("playerKO");
        this.cameras.main.shake(1000, 0.03);
        this.add.text(400, 220, "YOU LOSE", {
          fontSize: "56px", color: "#ff3131", fontStyle: "bold", stroke: "#000000", strokeThickness: 10,
        }).setOrigin(0.5);
      }
    });

    this.socket.on("dodgePrompt", (targetKey: string) => {
      if (this.gameEnded || !this.battleStarted) return;

      this.dodgeReady = true;
      this.dodgeKey = targetKey;
      this.dodgeText.setText(`DODGE ${this.dodgeKey}`).setColor("#00ffff").setScale(0.2);

      this.tweens.add({ targets: this.dodgeText, scale: 1, duration: 150, ease: "Back.Out" });
      this.cameras.main.flash(100, 100, 200, 255);
    });

    this.socket.on("opponentLeft", () => {
      if (this.gameEnded) return;
      this.gameEnded = true;
      this.wordText.setText("OPPONENT DISCONNECTED").setFontSize(36);
    });
  }
}