import type { ApolloServerPlugin } from "@apollo/server";
import type { InvocationContext } from "@azure/functions";
import { GraphQLError } from "graphql";

const CONNECTION_STRING = /mongodb(\+srv)?:\/\/[^\s"']+/gi;

// Logs only the text of the error. Database errors can carry connection details in other properties.
export const logError = (invocation: InvocationContext, label: string, error: unknown) => {
    const text = error instanceof Error ? error.stack || error.message : String(error);
    invocation.error(`${label}: ${text.replace(CONNECTION_STRING, '[connection string]')}`);
}

// Errors are returned to the caller without details, so this is the only place to see their cause.
export const errorLogging: ApolloServerPlugin<{ invocation: InvocationContext }> = {
    async requestDidStart() {
        return {
            async didEncounterErrors({ errors, contextValue }) {
                for (const error of errors) {
                    const cause = error.originalError || error;
                    // Invalid queries and refused access are the caller's mistakes, not failures.
                    if (cause instanceof GraphQLError) {
                        continue;
                    }
                    logError(contextValue.invocation, `GraphQL error in ${error.path?.join('.')}`, cause);
                }
            },
        };
    },
};
