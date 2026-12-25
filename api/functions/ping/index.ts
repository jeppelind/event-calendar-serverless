import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";

export const ping = async (_request: HttpRequest, context: InvocationContext): Promise<HttpResponseInit> => {
    context.log('HTTP trigger function processed a request.');

    return { body: 'pong' };
};

app.http('ping', {
    methods: ['GET'],
    authLevel: 'anonymous',
    handler: ping,
});
