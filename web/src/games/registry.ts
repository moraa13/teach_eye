import { lazy, type ComponentType } from "react";

export type GameMeta = {
  id: string;
  title: string;
  theme: string;
  description: string;
  component: ComponentType<{ onExit: () => void }>;
};

export const GAMES: GameMeta[] = [
  {
    id: "binariki",
    title: "Бинарики",
    theme: "Двоичные числа",
    description: "Заполни сетку 0 и 1: не больше двух подряд, строки и столбцы уникальны",
    component: lazy(() => import("./binariki/BinarikiGame")),
  },
  {
    id: "pixel-code",
    title: "Пиксель-код",
    theme: "Кодирование изображений",
    description: "Восстанови картинку по числовым подсказкам — нонограмма",
    component: lazy(() => import("./pixel-code/PixelCodeGame")),
  },
  {
    id: "graphs",
    title: "Мосты",
    theme: "Графы",
    description: "Соедини острова мостами: число = количество мостов, все связаны",
    component: lazy(() => import("./graphs/GraphsGame")),
  },
  {
    id: "logosvet",
    title: "Логосвет",
    theme: "Булева логика",
    description: "Расставь лампы так, чтобы осветить все клетки, но не светить друг на друга",
    component: lazy(() => import("./logosvet/LogosvetGame")),
  },
  {
    id: "constraints",
    title: "Ограничения",
    theme: "Constraint solving",
    description: "Заполни сетку цифрами 1-N: без повторов в строках, столбцах и блоках",
    component: lazy(() => import("./constraints/ConstraintsGame")),
  },
];
