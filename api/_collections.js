// Collection DynamoDB utilities for Vercel serverless functions
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, UpdateCommand, DeleteCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || 'eu-central-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const docClient = DynamoDBDocumentClient.from(client);

const COLLECTIONS_TABLE = (process.env.COLLECTIONS_TABLE_NAME || 'open-chords-collections').trim();

/**
 * Normalise the mutable fields shared by create and update
 */
export function normalizeCollectionFields(input, base = {}) {
  const out = { ...base };

  if (typeof input.name === 'string') {
    out.name = input.name.trim().slice(0, 120);
  }
  if (typeof input.description === 'string') {
    out.description = input.description.trim().slice(0, 500);
  }
  if (input.visibility === 'public' || input.visibility === 'private') {
    out.visibility = input.visibility;
  }
  if (Array.isArray(input.songIds)) {
    const seen = new Set();
    out.songIds = input.songIds
      .filter((id) => typeof id === 'string' && id)
      .filter((id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, 5000);
  }

  return out;
}

/**
 * List every collection (paginated scan)
 */
export async function listAllCollections() {
  const items = [];
  let exclusiveStartKey;

  try {
    do {
      const response = await docClient.send(new ScanCommand({
        TableName: COLLECTIONS_TABLE,
        ExclusiveStartKey: exclusiveStartKey,
      }));
      items.push(...(response.Items || []));
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey);

    return items;
  } catch (error) {
    console.error('Error listing collections:', error);
    return items;
  }
}

/**
 * Find a collection by its id (paginated scan; ids are not the table key)
 */
export async function getCollectionById(collectionId) {
  let exclusiveStartKey;

  do {
    const response = await docClient.send(new ScanCommand({
      TableName: COLLECTIONS_TABLE,
      FilterExpression: 'collectionId = :collectionId',
      ExpressionAttributeValues: {
        ':collectionId': collectionId,
      },
      ExclusiveStartKey: exclusiveStartKey,
    }));

    if (response.Items?.length) {
      return response.Items[0];
    }
    exclusiveStartKey = response.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return null;
}

/**
 * Create a new collection
 */
export async function saveCollection(userId, collection, ownerEmail = 'anonymous') {
  const now = new Date().toISOString();

  const item = {
    ...normalizeCollectionFields(collection, {
      userId,
      collectionId: String(collection.id),
      name: '',
      description: '',
      visibility: 'private',
      songIds: [],
    }),
    createdAt: now,
    updatedAt: now,
    ownerEmail,
  };

  await docClient.send(new PutCommand({
    TableName: COLLECTIONS_TABLE,
    Item: item,
    ConditionExpression: 'attribute_not_exists(collectionId)',
  }));

  return item;
}

/**
 * Update an existing collection (name, description, visibility, songs)
 */
export async function updateCollection(userId, collectionId, input) {
  const now = new Date().toISOString();
  const fields = normalizeCollectionFields(input);

  const sets = ['updatedAt = :updatedAt'];
  const names = {};
  const values = { ':updatedAt': now };

  const addField = (key, value, placeholder) => {
    names[`#${key}`] = key;
    sets.push(`#${key} = :${placeholder}`);
    values[`:${placeholder}`] = value;
  };

  if (fields.name !== undefined) addField('name', fields.name, 'name');
  if (fields.description !== undefined) addField('description', fields.description, 'description');
  if (fields.visibility !== undefined) addField('visibility', fields.visibility, 'visibility');
  if (fields.songIds !== undefined) addField('songIds', fields.songIds, 'songIds');

  const command = new UpdateCommand({
    TableName: COLLECTIONS_TABLE,
    Key: { userId, collectionId },
    UpdateExpression: 'SET ' + sets.join(', '),
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
    ReturnValues: 'ALL_NEW',
  });

  const response = await docClient.send(command);
  return response.Attributes;
}

/**
 * Delete a collection
 */
export async function deleteCollection(userId, collectionId) {
  await docClient.send(new DeleteCommand({
    TableName: COLLECTIONS_TABLE,
    Key: { userId, collectionId },
  }));
  return { success: true };
}
