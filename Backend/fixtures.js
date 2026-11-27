const specs = [
  ['Airlock', 'Door Total', 'easy', 10, 'Add the two door counts.', '+', '-', '5'],
  ['Engine', 'Thruster Sum', 'easy', 10, 'Add the two fuel readings.', '+', '*', '5'],
  ['Life Support', 'Oxygen Used', 'medium', 20, 'Subtract the second reading from the first.', '-', '+', '-1'],
  ['Navigation', 'Travel Grid', 'medium', 20, 'Multiply the two grid dimensions.', '*', '+', '6'],
  ['Bridge', 'Alert Total', 'hard', 30, 'Add the two alert counts.', '+', '-', '5'],
];

export const languages = ['python', 'cpp', 'java'];

export const challenges = specs.map(([room, title, difficulty, points, task, operator, bug, output], index) => ({
  id: index + 11,
  position: index + 1,
  room,
  title,
  difficulty,
  points,
  story: `The ${room} console is reporting the wrong number.`,
  expectedBehavior: `Read two integers and print one integer. ${task}`,
  sampleTests: [{ input: '2 3', expectedOutput: output }],
  starter: {
    python: `a, b = map(int, input().split())\nprint(a ${bug} b)`,
    cpp: `#include <iostream>\nint main() {\n  int a, b;\n  std::cin >> a >> b;\n  std::cout << a ${bug} b;\n}`,
    java: `import java.util.Scanner;\nclass Main {\n  public static void main(String[] args) {\n    Scanner in = new Scanner(System.in);\n    int a = in.nextInt(), b = in.nextInt();\n    System.out.println(a ${bug} b);\n  }\n}`,
  },
  mockOperator: operator,
}));
