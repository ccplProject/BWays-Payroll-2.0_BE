export class TRNMATERIALREQH_CONST {
    public static readonly TABLE_HEADER = 'TRNMATERIALREQH';
    public static readonly TABLE_DETAIL = 'TRNMATERIALREQD';
    public static readonly TABLE_APPROVAL = 'TRNMATERIALREQAPPROVAL';

    public static readonly TRAN_TYPE = 115;
    public static readonly TRAN_SUBTYPE = 11;

    // .NET STATUS_CODE Convention (20 + ApprovalLevel + 1)
    public static readonly STATUS_APPROVED = 0;
    public static readonly STATUS_DELETED = 1;
    public static readonly STATUS_REJECTED = 11;
    public static readonly STATUS_PENDING_HOD = 21;  // Level 1
    public static readonly STATUS_PENDING_HR = 22;   // Level 2
    public static readonly STATUS_PENDING_MGMT = 23; // Level 3
}

