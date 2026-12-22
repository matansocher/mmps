import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { getWebSearchResponse } from '@services/openai';

const schema = z.object({
  query: z.string().describe('The search query or question to look up on the web. Be specific and include any relevant context.'),
});

async function runner({ query }: z.infer<typeof schema>) {
  const { text, citations } = await getWebSearchResponse({
    source: 'web-search',
    input: query,
    instructions: 'You are a web search assistant. Answer the query using up-to-date information from the web. Be concise and factual, and rely on the search results.',
  });

  return {
    query,
    answer: text,
    sources: citations.map((c) => ({ title: c.title, url: c.url })),
  };
}

export const webSearchTool = tool(runner, {
  name: 'web_search',
  description:
    'Search the internet for current information (news, prices, recent developments) or facts that need verification. An explicit request for headlines is enough. For a vague check-in without a topic in context, ask what the user means before searching. Base your answer on the results and cite the most relevant sources as markdown links.',
  schema,
});
