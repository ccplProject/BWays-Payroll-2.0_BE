--********************************
--HR-CIRCULAR
--********************************

CREATE TABLE [dbo].[TRNHRCIRCULAR](
	[TRAN_NO] [bigint] NOT NULL,
	[TITLE] [nvarchar](200) NOT NULL,
	[CATEGORY] [varchar](50) NOT NULL,
	[DESCRIPTION] [nvarchar](max) NULL,
	[FILE_NAME] [nvarchar](255) NULL,
	[FILE_PATH] [nvarchar](500) NULL,
	[MIME_TYPE] [varchar](100) NULL,
	[SCHEDULE_AT] [datetime] NULL,
	[IS_SENT] [bit] NOT NULL,
	[IS_ACTIVE] [bit] NOT NULL,
	[STATUS_CODE] [int] NOT NULL,
	[SYSADD_LOGIN] [varchar](50) NULL,
	[SYSADD_DATETIME] [varchar](50) NULL,
	[SYSCHNG_LOGIN] [varchar](50) NULL,
	[SYSCHNG_DATETIME] [varchar](50) NULL,
PRIMARY KEY CLUSTERED 
(
	[TRAN_NO] ASC
)WITH (PAD_INDEX = OFF, STATISTICS_NORECOMPUTE = OFF, IGNORE_DUP_KEY = OFF, ALLOW_ROW_LOCKS = ON, ALLOW_PAGE_LOCKS = ON) ON [PRIMARY]
) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY]
GO

ALTER TABLE [dbo].[TRNHRCIRCULAR] ADD  DEFAULT ('Circular') FOR [CATEGORY]
GO

ALTER TABLE [dbo].[TRNHRCIRCULAR] ADD  DEFAULT ((0)) FOR [IS_SENT]
GO

ALTER TABLE [dbo].[TRNHRCIRCULAR] ADD  DEFAULT ((1)) FOR [IS_ACTIVE]
GO

ALTER TABLE [dbo].[TRNHRCIRCULAR] ADD  DEFAULT ((0)) FOR [STATUS_CODE]
GO

--*********************************************************************************************

--********************************
--USRMENUS
--********************************

INSERT INTO USRMENUS 
(COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE, MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE, PICTURE_FILE, SHORTCUT_KEY, IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME, DEFALUT_MENU_CAPTION, CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE)
 VALUES 
 (10, 95, 0, 950400000, 'Advance Given', 'BWAYSSTD', 11, 'Transactions/PayApprovalList.Aspx', 10712, 'PayTranAdvanceGiven.Aspx', NULL, 'PayTranAdvanceGiven.Aspx', 'PayTranAdvanceGiven.Aspx', NULL, NULL, 0, 0, 0, '2026121010:58:26', 'BWAYS', NULL, NULL, 0, NULL, NULL, NULL);



INSERT INTO USRMENUS (COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE, MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE, PICTURE_FILE, SHORTCUT_KEY, IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME, DEFALUT_MENU_CAPTION, CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE) VALUES (10, 101, 1010400000, 1010404000, 'HR Circular', NULL, 11, '/pages/hr-circular', 10018, NULL, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, NULL, NULL, 'HR Circular', NULL, 1, '/pages/hr-circular', 11, NULL);


select * from MENUS where MODULE_NO=95


select * from MODULES

--*********************************************************************************************

--********************************
--TRNPAYLOANPOST
--********************************

ALTER TABLE TRNPAYLOANPOST ALTER COLUMN SYSADD_LOGIN NVARCHAR(30);

--*********************************************************************************************

--********************************
--CNFTRANTYPES(advance salary )
--********************************
UPDATE CNFTRANTYPES
SET APPROVAL_REQUIRED = 1
WHERE TRAN_TYPE = 101 AND TRAN_SUBTYPE = 11 AND STATUS_CODE = 0;

--*********************************************************************************************
 
 /*/*/*/*/*///*//*/*/*/*/*/*/*/*/*/*/*/*/*////*/*/*///*/*/*
--**********************************
--select * from USRMENUS where MODULE_NO=99 and parent=0

--**********************************
-- NEW TABLE FOR HR-CIRCULAR 
--**********************************

/*CREATE TABLE TRNHRCIRCULAR (
    TRAN_NO          BIGINT        PRIMARY KEY,
    TITLE            NVARCHAR(200) NOT NULL,
    CATEGORY         VARCHAR(50)   NOT NULL DEFAULT 'Circular',
    DESCRIPTION      NVARCHAR(MAX) NULL,
    FILE_NAME        NVARCHAR(255) NULL,
    FILE_PATH        NVARCHAR(500) NULL,
    MIME_TYPE        VARCHAR(100)  NULL,
    SCHEDULE_AT      DATETIME      NULL,
    IS_SENT          BIT           NOT NULL DEFAULT 0,
    IS_ACTIVE        BIT           NOT NULL DEFAULT 1, -- 1 = Active (Employees ला दिसेल), 0 = Inactive
    STATUS_CODE      INT           NOT NULL DEFAULT 0, -- 0 = Normal, 1 = Deleted
    SYSADD_LOGIN     VARCHAR(50)   NULL,
    SYSADD_DATETIME  VARCHAR(50)   NULL,
    SYSCHNG_LOGIN    VARCHAR(50)   NULL,
    SYSCHNG_DATETIME VARCHAR(50)   NULL
);*/

--**********************************
-- select * from USRMENUS where MODULE_NO=99 and parent=0

--PayHrCircularComponent,pages/Transaction/pay-hr-circular/pay-hr-circular -- class name
--Transaction/pay-hr-circular-list -- menu nav page
--Transaction/pay-hr-circular -- view page
-- DOC NO - 11512
--**********************************

--**********************************
-- update query for Material Requisition Report
--**********************************
-- select * from USRMENUS where PARENT=450200000
--**********************************
/*UPDATE USRMENUS
SET MENU_DOC_NO = 0
WHERE COMPANY_ID = 10
  AND MODULE_NO = 45
  AND PARENT = 450200000
  AND MENU_KEY = 450201100;*/
--**********************************

--**********************************
-- insert query for CNFTRANTYPES
--**********************************

--**********************************
-- select * from CNFTRANTYPES
--**********************************

/*INSERT INTO CNFTRANTYPES 
(TRAN_TYPE, TRAN_SUBTYPE, TRAN_SERIES, MODULE_NO, SHORT_NAME, NAME, LONG_NAME, TRAN_DAYS, TRAN_NO, VIEW_DAYS, IS_MONTHNO, IS_PRE_PRINTED, IS_MULTI_PRINT, PRINTS_ACCROSS, IS_ONLINEPRINT, APPROVAL_REQUIRED, APPROVAL_LEVEL, NAVIGATION_OPTIONS, STATUS_CODE, SYS_DATE, USER_NAME)
VALUES 
(115, 12, 12, 99, 'HRC', 'HR Circular', 'HR Circular', 1, 1, 10, 0, 0, 0, 0, 0, 1, 3, 11110, 0, '2026121010:58:26', 'BWAYS');*/

--**********************************

INSERT INTO USRMENUS 
(COMPANY_ID, MODULE_NO, PARENT, MENU_KEY, MENU_CAPTION, MENU_SEGMENT, MENU_OPTION_TYPE, MENU_NAV_PAGE, MENU_DOC_NO, MENU_OPT_PAGE, MENU_PRINT_PAGE, MENU_VIEW_PAGE, MENU_DOC_PAGE, PICTURE_FILE, SHORTCUT_KEY, IS_VISIBLE, IS_ENABLED_TO_ALL, SORT_ORDER, SYS_DATE, USER_NAME, DEFALUT_MENU_CAPTION, CLASS_NAME, IS_MENU_SOURCE, NG_MENU_NAV_PAGE, NG_MENU_OPT_PAGE, NG_MENU_VIEW_PAGE) 
VALUES 
(10, 99, 0, 990500000, 'HR Circular', 'BWAYSSTD', 11, 'Transaction/pay-hr-circular-list', 11512, 'Transaction/pay-hr-circular', NULL, 'Transaction/pay-hr-circular', 'Transaction/pay-hr-circular', NULL, NULL, 0, 0, 0, '2026121510:55:27', 'BWAYS', 'HR Circular', 'PayHrCircularComponent,pages/Transaction/pay-hr-circular/pay-hr-circular', 1, 'Transaction/pay-hr-circular-list', 'Transaction/pay-hr-circular', 'Transaction/pay-hr-circular');


INSERT INTO USRMSTMODULES (COMPANY_ID, MODULE_NO, MODULE_PAGE, MODULE_NAME, STATUS_CODE, SYS_DATE, USER_NAME) VALUES (10, 95, 'Dashboard/DBReminderInfo.Aspx', 'Approval', 0, '2026121811:24:34', 'sa');

------------------------------

added a new columns in hr-circular 

ALTER TABLE TRNHRCIRCULAR
ADD
    REPEAT_COUNT INT NOT NULL DEFAULT 1,
    INTERVAL_MINUTES INT NOT NULL DEFAULT 0,
    SENT_COUNT INT NOT NULL DEFAULT 0,
    LAST_SENT_AT DATETIME NULL;