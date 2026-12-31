import mongoose from 'mongoose';

export function isDuplicateKey(error, ...fields) {
  return error.code === 11000 && fields.some(field => error.keyPattern?.[field] === 1);
}

export function isDatabaseUnavailable(error) {
  const { mongo } = mongoose;
  return error instanceof mongo.MongoNetworkError ||
    error instanceof mongo.MongoServerSelectionError ||
    error instanceof mongoose.Error.MongooseServerSelectionError ||
    error instanceof mongo.MongoOperationTimeoutError ||
    error instanceof mongo.MongoNotConnectedError ||
    error instanceof mongo.MongoTopologyClosedError;
}
