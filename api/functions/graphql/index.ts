import { ApolloServer } from "@apollo/server";
import { startServerAndCreateHandler } from "@as-integrations/azure-functions";
import { app } from "@azure/functions";
import { readFileSync } from "fs";
import { join } from "path";
import resolvers from "./resolvers";
import db from '../lib/mongodb';

type User = Awaited<ReturnType<typeof db.findUserByToken>>;

export type GraphQLContext = {
  user?: User,
}

const typeDefs = readFileSync(join(__dirname, '..', '..', 'graphql', 'schema.graphql'), 'utf8');

const server = new ApolloServer<GraphQLContext>({
  typeDefs,
  resolvers,
  // Apollo only hides these by default when NODE_ENV is "production", which Azure doesn't set.
  includeStacktraceInErrorResponses: false,
});

// CORS is handled by the Function App's own CORS settings in Azure.
export const graphql = startServerAndCreateHandler(server, {
  context: async ({ req }) => {
    let token = req.headers.get('authorization') || '';
    await db.init();

    if (token === '') {
      return {};
    }
    if (token.startsWith('Bearer ')) {
      token = token.substring(7);
    }

    const user = await db.findUserByToken(token);
    return { user };
  },
});

app.http('graphql', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  handler: graphql,
});
