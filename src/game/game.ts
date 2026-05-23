import Phaser from "phaser";
import MainScene from "../scenes/MainScene";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  parent: "game-container",
  scene: [MainScene],
};

const StartGame = () => {
  return new Phaser.Game(config);
};

export default StartGame;