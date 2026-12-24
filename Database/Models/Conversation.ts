import mongoose, { Schema, Document } from 'mongoose';

export interface IConversationSource {
  id: string;
  title: string;
  publisher: string;
  url: string;
  date?: string;
}

export interface IConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  sources?: IConversationSource[];
  toolNames?: string[];
  dataProvenance?: string[];
}

export interface IConversation extends Document {
  conversationId: string;
  userId: string;
  fieldId?: string;
  language: 'en' | 'ta' | 'hi' | 'te' | 'kn' | 'ml';
  provider: string;
  modelName: string;
  messages: IConversationMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const ConversationSchema: Schema = new Schema(
  {
    conversationId: { type: String, required: true, unique: true, trim: true },
    userId: { type: String, required: true, index: true },
    fieldId: { type: String, trim: true },
    language: {
      type: String,
      enum: ['en', 'ta', 'hi', 'te', 'kn', 'ml'],
      default: 'en',
    },
    provider: { type: String, default: 'unconfigured' },
    modelName: { type: String, default: 'none' },
    messages: [
      {
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: { type: String, required: true, maxlength: 8000 },
        timestamp: { type: Date, required: true, default: Date.now },
        sources: [
          {
            id: String,
            title: String,
            publisher: String,
            url: String,
            date: String,
          },
        ],
        toolNames: [{ type: String }],
        dataProvenance: [{ type: String }],
      },
    ],
  },
  { timestamps: true }
);

ConversationSchema.index({ userId: 1, updatedAt: -1 });

export default mongoose.models.Conversation ||
  mongoose.model<IConversation>('Conversation', ConversationSchema);
