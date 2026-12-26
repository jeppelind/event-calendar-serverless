import type { Types } from "mongoose";

export type EventModel = {
    _id?: string | Types.ObjectId;
    name: string;
    description?: string;
    startDate: Date;
    endDate?: Date;
}
