# Events API

Azure Functions API for fetching data from a MongoDB database.

## Environment variables
Name | Description
--- | ---
DB_CONNECTION_STRING | Url to database

## Endpoints
`login` - Accepts user credentials (`email` and `password`) in a JSON body and returns user data on succeful aunthentication.

`graphql` - GraphQL endpoint for reading and manipulating the event data.