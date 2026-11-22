import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { callAI, validSelections, planOutputSchema } = await import(
  "../src/lib/ai"
);
if (!process.env.AI_API_KEY || !process.env.AI_MODEL) {
  console.log(
    "SKIPPED: AI_API_KEY / AI_MODEL chưa cấu hình. Không có lần gọi AI thật nào được xác nhận.",
  );
  process.exitCode = 2;
} else {
  const candidates = [
    {
      slotId: "demo-dinner",
      recipes: [
        {
          id: "bo-xao-nam-standard",
          name: "Cơm bò xào nấm",
          kcal: 600,
          price: 79000,
        },
      ],
    },
  ];
  const result = await callAI(
    "smoke_test",
    { targetKcalPerPortion: 600, candidates },
    planOutputSchema,
  );
  const valid = validSelections(result.value, candidates);
  console.log(
    JSON.stringify({
      status: result.status,
      schemaValid: !!valid,
      slots: valid?.length || 0,
    }),
  );
  if (!valid || result.status !== "Gợi ý bằng AI API") process.exitCode = 1;
}
