import { Schema, model, type HydratedDocument, type Model } from 'mongoose';

type ResourceType = 'ROOM' | 'EQUIPMENT' | 'LAB';

interface ResourceBookingLock {
  token: string;
  expiresAt: Date;
}

interface IResource {
  tenantId: string;
  name: string;
  type: ResourceType;
  location: string;
  isAvailable: boolean;
  /** Short-lived lock that serializes concurrent bookings of this resource. */
  bookingLock?: ResourceBookingLock;
  createdAt: Date;
  updatedAt: Date;
}

type ResourceDocument = HydratedDocument<IResource>;

const bookingLockSchema = new Schema<ResourceBookingLock>(
  {
    token: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { _id: false },
);

const resourceSchema = new Schema<IResource>(
  {
    tenantId: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, required: true, enum: ['ROOM', 'EQUIPMENT', 'LAB'] },
    location: { type: String, required: true, trim: true },
    isAvailable: { type: Boolean, required: true, default: true },
    bookingLock: { type: bookingLockSchema, required: false },
  },
  { timestamps: true },
);

resourceSchema.index({ tenantId: 1, type: 1 });

const ResourceModel: Model<IResource> = model<IResource>('Resource', resourceSchema);

export {
  ResourceModel,
  resourceSchema,
  type IResource,
  type ResourceBookingLock,
  type ResourceDocument,
  type ResourceType,
};
