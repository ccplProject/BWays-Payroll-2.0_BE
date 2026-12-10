drop table TRNREQUISITIONH
go 
drop table TRNREQUISITIONI

---	DATABASE CHANGES ANGUALR SITE :: START
ALTER TABLE USRMENUS ADD [CLASS_NAME]		[dbo].[UTypeLongText2] 
ALTER TABLE USRMENUS ADD [IS_MENU_SOURCE]	[int] NULL DEFAULT 0
ALTER TABLE USRMENUS ADD [NG_MENU_NAV_PAGE] [dbo].[UTypeLongText2] 
ALTER TABLE USRMENUS ADD [NG_MENU_OPT_PAGE] [dbo].[UTypeLongText2] 
ALTER TABLE USRMENUS ADD [NG_MENU_VIEW_PAGE][dbo].[UTypeLongText2] 
GO
UPDATE USRMENUS set [IS_MENU_SOURCE] = 0 -----------0 : .NET | 1 Angular
GO

---	DATABASE CHANGES ANGUALR SITE :: END




-- ====================================================================================================
-- MATERIAL REQUISITION MODULE (NEW MODULE + CNFTRANTYPES + USRMENUS + TRANSACTION TABLES)
-- Uses existing User-Defined Data Types (UType*) where applicable; all text fields are NVARCHAR.
-- ====================================================================================================

-- 1. Register New Module in USRMSTMODULES (MODULE_NO = 45: Material Requisition)
IF NOT EXISTS (SELECT 1 FROM USRMSTMODULES WHERE COMPANY_ID = 10 AND MODULE_NO = 45)
BEGIN
    INSERT INTO USRMSTMODULES (COMPANY_ID, MODULE_NO, MODULE_PAGE, MODULE_NAME, STATUS_CODE, SYS_DATE, USER_NAME)
    VALUES (10, 45, 'Dashboard/DBReminderInfo.Aspx', N'Material Requisition', 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS');
END
GO

-- 2. Register Transaction Type in CNFTRANTYPES (TRAN_TYPE = 115, TRAN_SUBTYPE = 11, 3 Approval Levels: HOD -> HR -> Management)
IF NOT EXISTS (SELECT 1 FROM CNFTRANTYPES WHERE TRAN_TYPE = 115 AND TRAN_SUBTYPE = 11)
BEGIN
    INSERT INTO CNFTRANTYPES (
        TRAN_TYPE, TRAN_SUBTYPE, TRAN_SERIES, MODULE_NO, SHORT_NAME, NAME, LONG_NAME,
        TRAN_DAYS, TRAN_NO, VIEW_DAYS, IS_MONTHNO, IS_PRE_PRINTED, IS_MULTI_PRINT,
        PRINTS_ACCROSS, IS_ONLINEPRINT, APPROVAL_REQUIRED, APPROVAL_LEVEL,
        NAVIGATION_OPTIONS, STATUS_CODE, SYS_DATE, USER_NAME
    )
    VALUES (
        115, 11, 11, 45, N'MatReq', N'Material Requisition', N'Material Requisition',
        1, 1, 10, 0, 0, 0,
        0, 0, 1, 3,
        '11110', 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS'
    );
END
GO

-- 3. Register Menus in USRMENUS (Angular + Off-Canvas via CLASS_NAME)
-- 3.1 Parent Menu: Transactions under Module 45
IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450100000')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '0', '450100000', N'Transactions', 'BWAYSSTD', 0,
        NULL, 0, NULL, NULL, NULL, NULL,
        0, 0, 1, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        NULL, 1, NULL, NULL, NULL
    );
END
GO

-- 3.2 Child Menu: Material Requisition (Create / My Requests)
IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450101100')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '450100000', '450101100', N'Material Requisition', 'BWAYSSTD', 11,
        'Transaction/pay-material-requisition-list', 11511, 'Transaction/pay-material-requisition', NULL, 'Transaction/pay-material-requisition', 'Transaction/pay-material-requisition',
        0, 0, 1, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        N'PayMaterialRequisitionComponent,pages/Transaction/pay-material-requisition/pay-material-requisition', 1,
        N'Transaction/pay-material-requisition-list', N'Transaction/pay-material-requisition', N'Transaction/pay-material-requisition'
    );
END
GO

-- 3.3 Child Menu: Approve Material Requisition (HOD / HR / Management under Module 45 & Module 95 Approval)
IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450101200')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '450100000', '450101200', N'Approve Material Requisition', 'BWAYSSTD', 11,
        'Transaction/pay-material-requisition-approval', 11511, 'Transaction/pay-material-requisition', NULL, 'Transaction/pay-material-requisition', 'Transaction/pay-material-requisition',
        0, 0, 2, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        N'PayMaterialRequisitionComponent,pages/Transaction/pay-material-requisition/pay-material-requisition', 1,
        N'Transaction/pay-material-requisition-approval', N'Transaction/pay-material-requisition', N'Transaction/pay-material-requisition'
    );
END
GO

-- 4. Transaction Header Table: TRNMATERIALREQH
-- STATUS_CODE: 21 = Pending HOD, 22 = Pending HR, 23 = Pending Management, 0 = Approved, 11 = Rejected, 1 = Deleted
IF OBJECT_ID('dbo.TRNMATERIALREQH', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[TRNMATERIALREQH] (
        [REQ_NO]           [bigint] IDENTITY(1,1) NOT NULL,
        [TRAN_TYPE]        [int] NOT NULL DEFAULT 115,
        [TRAN_SUBTYPE]     [int] NOT NULL DEFAULT 11,
        [TRAN_DATE]        [dbo].[UTypeDate] NULL,
        [EMP_NO]           [int] NOT NULL,
        [REMARK]           [dbo].[UTypeLongText2] NULL,
        [STATUS_CODE]      [int] NOT NULL DEFAULT 21,
        [SYSADD_DATETIME]  [dbo].[UTypeDateTime] NULL,
        [SYSADD_LOGIN]     [dbo].[UTypeUserLogin] NULL,
        [SYSCHNG_DATETIME] [dbo].[UTypeDateTime] NULL,
        [SYSCHNG_LOGIN]    [dbo].[UTypeUserLogin] NULL,
        [SYSAPR_DATETIME]  [dbo].[UTypeDateTime] NULL,
        [SYSAPR_LOGIN]     [dbo].[UTypeUserLogin] NULL,
        CONSTRAINT [PK_TRNMATERIALREQH] PRIMARY KEY CLUSTERED ([REQ_NO] ASC)
    );
END
GO

-- 5. Transaction Detail (Items) Table: TRNMATERIALREQD
IF OBJECT_ID('dbo.TRNMATERIALREQD', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[TRNMATERIALREQD] (
        [REQ_NO]        [bigint] NOT NULL,
        [SR_NO]         [int] NOT NULL,
        [MATERIAL_NAME] [dbo].[UTypeLongText2] NOT NULL,
        [QTY]           [dbo].[UTypeDecimal2] NOT NULL DEFAULT 0,
        [UNIT]          [dbo].[UTypeShortText1] NULL,
        [REQUIRED_DATE] [dbo].[UTypeDate] NULL,
        [PURPOSE]       [dbo].[UTypeLongText3] NULL,
        [STATUS_CODE]   [int] NOT NULL DEFAULT 21,
        CONSTRAINT [PK_TRNMATERIALREQD] PRIMARY KEY CLUSTERED ([REQ_NO] ASC, [SR_NO] ASC),
        CONSTRAINT [FK_TRNMATERIALREQD_H] FOREIGN KEY ([REQ_NO]) REFERENCES [dbo].[TRNMATERIALREQH] ([REQ_NO])
    );
END
GO

-- 6. Transaction Approval Log Table: TRNMATERIALREQAPPROVAL
IF OBJECT_ID('dbo.TRNMATERIALREQAPPROVAL', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[TRNMATERIALREQAPPROVAL] (
        [REQ_NO]          [bigint] NOT NULL,
        [SR_NO]           [int] NOT NULL,
        [APPROVAL_LEVEL]  [int] NOT NULL, -- 1 = HOD, 2 = HR, 3 = Management
        [EMP_NO]          [int] NULL,
        [STATUS_CODE]     [int] NOT NULL, -- 21/22/23/0/11
        [REMARK]          [dbo].[UTypeLongText2] NULL,
        [SYSADD_DATETIME] [dbo].[UTypeDateTime] NULL,
        [SYSADD_LOGIN]    [dbo].[UTypeUserLogin] NULL,
        CONSTRAINT [PK_TRNMATERIALREQAPPROVAL] PRIMARY KEY CLUSTERED ([REQ_NO] ASC, [SR_NO] ASC),
        CONSTRAINT [FK_TRNMATERIALREQAPPROVAL_H] FOREIGN KEY ([REQ_NO]) REFERENCES [dbo].[TRNMATERIALREQH] ([REQ_NO])
    );
END
GO

-- 7. Register Reports Section under Module 45 (Material Requisition)
IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450200000')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '0', '450200000', N'Reports', 'BWAYSSTD', 0,
        NULL, 0, NULL, NULL, NULL, NULL,
        0, 0, 2, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        NULL, 1, NULL, NULL, NULL
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450201100')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '450200000', '450201100', N'Material Requisition Report', 'BWAYSSTD', 11,
        'Transaction/pay-material-requisition-report', 11512, NULL, NULL, NULL, NULL,
        0, 0, 1, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        NULL, 1,
        N'Transaction/pay-material-requisition-report', NULL, NULL
    );
END
GO

-- ====================================================================================================
-- 8. APPROVAL LEVEL CONFIGURATION (CNFREPORTH & CNFREPORTD - ERP PATTERN, NO CNFTRANTYPES ENTRY)
-- ====================================================================================================

IF OBJECT_ID('dbo.CNFREPORTH', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[CNFREPORTH] (
        [REPORT_CODE]      [int] NOT NULL,
        [SR_NO]            [int] NOT NULL,
        [CODE]             [int] NOT NULL,
        [MODULE_NO]        [int] NOT NULL,
        [NAME]             [dbo].[UTypeLongText1] NOT NULL,
        [AC_TYPE]          [int] NULL DEFAULT 1,
        [TYPE]             [dbo].[UTypeLongText1] NULL,
        [SUB_TYPE]         [int] NULL,
        [SEGMENT]          [dbo].[UTypeShortText2] NULL DEFAULT N'BWAYSSTD',
        [SYSADD_DATETIME]  [dbo].[UTypeDateTime] NULL,
        [SYSADD_LOGIN]     [dbo].[UTypeUserLogin] NULL,
        [SYSCHNG_DATETIME] [dbo].[UTypeDateTime] NULL,
        [SYSCHNG_LOGIN]    [dbo].[UTypeUserLogin] NULL,
        [STATUS_CODE]      [int] NOT NULL DEFAULT 0,
        [SYS_DATE]         [dbo].[UTypeDateTime] NULL,
        [USER_NAME]        [dbo].[UTypeLongText1] NULL,
        CONSTRAINT [PK_CNFREPORTH] PRIMARY KEY CLUSTERED ([REPORT_CODE] ASC, [CODE] ASC)
    );
END
GO

IF OBJECT_ID('dbo.CNFREPORTD', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[CNFREPORTD] (
        [REPORT_CODE]      [int] NOT NULL,
        [CODE]             [int] NOT NULL,
        [AC_TYPE]          [int] NOT NULL DEFAULT 1,
        [AC_CODE]          [int] NOT NULL,
        [AC_CATG]          [int] NULL DEFAULT 0,
        [REF_CODE]         [int] NULL DEFAULT 0,
        [BKCH_GLACNO]      [int] NULL,
        [SYSADD_DATETIME]  [dbo].[UTypeDateTime] NULL,
        [SYSADD_LOGIN]     [dbo].[UTypeUserLogin] NULL,
        [SYSCHNG_DATETIME] [dbo].[UTypeDateTime] NULL,
        [SYSCHNG_LOGIN]    [dbo].[UTypeUserLogin] NULL,
        [STATUS_CODE]      [int] NOT NULL DEFAULT 0,
        [SYS_DATE]         [dbo].[UTypeDateTime] NULL,
        [USER_NAME]        [dbo].[UTypeLongText1] NULL,
        CONSTRAINT [PK_CNFREPORTD] PRIMARY KEY CLUSTERED ([REPORT_CODE] ASC, [CODE] ASC, [AC_CODE] ASC)
    );
END
GO

-- Seed Material Requisition Approval Levels in CNFREPORTH (REPORT_CODE = 450001)
IF NOT EXISTS (SELECT 1 FROM CNFREPORTH WHERE REPORT_CODE = 450001 AND CODE = 10001)
BEGIN
    INSERT INTO CNFREPORTH (REPORT_CODE, SR_NO, CODE, MODULE_NO, NAME, AC_TYPE, TYPE, SUB_TYPE, SEGMENT, SYSADD_DATETIME, SYSADD_LOGIN, SYSCHNG_DATETIME, SYSCHNG_LOGIN, STATUS_CODE, SYS_DATE, USER_NAME)
    VALUES (450001, 1, 10001, 45, N'Level 1 - HOD', 1, N'115', 11, N'BWAYSSTD', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS');
END
GO

IF NOT EXISTS (SELECT 1 FROM CNFREPORTH WHERE REPORT_CODE = 450001 AND CODE = 10002)
BEGIN
    INSERT INTO CNFREPORTH (REPORT_CODE, SR_NO, CODE, MODULE_NO, NAME, AC_TYPE, TYPE, SUB_TYPE, SEGMENT, SYSADD_DATETIME, SYSADD_LOGIN, SYSCHNG_DATETIME, SYSCHNG_LOGIN, STATUS_CODE, SYS_DATE, USER_NAME)
    VALUES (450001, 2, 10002, 45, N'Level 2 - HR', 1, N'115', 11, N'BWAYSSTD', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS');
END
GO

IF NOT EXISTS (SELECT 1 FROM CNFREPORTH WHERE REPORT_CODE = 450001 AND CODE = 10003)
BEGIN
    INSERT INTO CNFREPORTH (REPORT_CODE, SR_NO, CODE, MODULE_NO, NAME, AC_TYPE, TYPE, SUB_TYPE, SEGMENT, SYSADD_DATETIME, SYSADD_LOGIN, SYSCHNG_DATETIME, SYSCHNG_LOGIN, STATUS_CODE, SYS_DATE, USER_NAME)
    VALUES (450001, 3, 10003, 45, N'Level 3 - Management', 1, N'115', 11, N'BWAYSSTD', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS');
END
GO

-- Register Config Menu under Module 45 (Master & Configurations -> Approval Designation Link)
IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450000000')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '0', '450000000', N'Master & Configurations', 'BWAYSSTD', 0,
        NULL, 0, NULL, NULL, NULL, NULL,
        0, 0, 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        NULL, 1, NULL, NULL, NULL
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '450001100')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 45, '450000000', '450001100', N'Approval Designation Link', 'BWAYSSTD', 11,
        'Config/report-link/45', 0, 'Config/pay-report-link-entry', NULL, 'Config/pay-report-link-entry', 'Config/pay-report-link-entry',
        0, 0, 1, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        N'PayReportLinkEntryComponent,pages/Config/pay-report-link-entry/pay-report-link-entry', 1,
        N'Config/report-link/45', N'Config/pay-report-link-entry', N'Config/pay-report-link-entry'
    );
END
GO

-- ====================================================================================================
-- 9. LEAVE MANAGEMENT LINKING CONFIG (MOBILE APP - ATTACHMENT REQUIRED FOR LEAVE TYPE)
-- ====================================================================================================

-- AC_TYPE = 2 -> MSTPAYLEAVES (Code, Name)
IF NOT EXISTS (SELECT 1 FROM CNFREPORTH WHERE REPORT_CODE = 250001 AND CODE = 10001)
BEGIN
    INSERT INTO CNFREPORTH (REPORT_CODE, SR_NO, CODE, MODULE_NO, NAME, AC_TYPE, TYPE, SUB_TYPE, SEGMENT, SYSADD_DATETIME, SYSADD_LOGIN, SYSCHNG_DATETIME, SYSCHNG_LOGIN, STATUS_CODE, SYS_DATE, USER_NAME)
    VALUES (250001, 1, 10001, 25, N'Attachment Required For Leave Type', 2, N'107', 11, N'BWAYSSTD', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'ADMIN', 0, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS');
END
GO

-- Register Menu under Module 25 (Leave Management -> Master & Configurations -> Leave Linking Config)
IF NOT EXISTS (SELECT 1 FROM USRMENUS WHERE COMPANY_ID = 10 AND MENU_KEY = '250101200')
BEGIN
    INSERT INTO USRMENUS (
        COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE,
        MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE,
        IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME,
        CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE
    )
    VALUES (
        10, 25, '250100000', '250101200', N'Leave Linking Config', 'BWAYSSTD', 11,
        'Config/report-link/25', 0, 'Config/pay-report-link-entry', NULL, 'Config/pay-report-link-entry', 'Config/pay-report-link-entry',
        0, 0, 2, CONVERT(VARCHAR(8), GETDATE(), 112) + CONVERT(VARCHAR(8), GETDATE(), 108), N'BWAYS',
        N'PayReportLinkEntryComponent,pages/Config/pay-report-link-entry/pay-report-link-entry', 1,
        N'Config/report-link/25', N'Config/pay-report-link-entry', N'Config/pay-report-link-entry'
    );
END
GO
