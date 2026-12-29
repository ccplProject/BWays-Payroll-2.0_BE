<%@ Import Namespace="System.Web" %>
<%@ Import NameSpace="System.Data"%>
<%@ Import Namespace="System.Configuration" %>
<%@ Import Namespace="System.Data.SQLClient" %>
<%@ Import Namespace="System.Web.SessionState" %>
<%@ Import Namespace="CCPL.Admin.BOUSRWorkLog" %>

<Script Runat="Server">

	Sub Application_OnStart()

	    Dim Cndb 		As New SqlConnection
		Dim dsSystem	AS New Dataset()		

		Dim DBServer	As String
		Dim Database 	As String
		Dim UserID 		As String
		Dim Password 	As String

		DBServer 	= ConfigurationManager.AppSettings("DBServerName")
		Database 	= ConfigurationManager.AppSettings("DataBaseName")
		UserID 		= ConfigurationManager.AppSettings("DBUserId") 
		Password 	= ConfigurationManager.AppSettings("DBPassword")
		
		Application("CompanyID") 		= ConfigurationManager.AppSettings("CompanyID")
		Application("MasterCompanyID") 	= ConfigurationManager.AppSettings("MasterCompanyID")
		Application("CompanyName") 		= ConfigurationManager.AppSettings("CompanyName")
		
		Cndb.ConnectionString 		 	= ConfigurationManager.AppSettings("PAYDatabase")
		Dim objAdapter As SqlDataAdapter = New SqlDataAdapter("SELECT * FROM CNFCOMPANY WHERE COMPANY_ID = " & Application("CompanyID"), Cndb)

		objAdapter.Fill(dsSystem)
	
		Application("SystemName") 		= "BWays-HRMS"

		Application("GroupShortName")   = ConfigurationManager.AppSettings("GroupShortName")
		Application("SupportRegKey") 	= ConfigurationManager.AppSettings("SupportRegKey")

		Application("DefaultConnectionString") = ConfigurationManager.AppSettings("DefaultConnectionString").Replace("$DBSERVER$", DBServer).Replace("$DATABASE$", Database).Replace("$USERID$", UserID).Replace("$PASSWORD$", Password)
		Application("UserDatabase") 	= ConfigurationManager.AppSettings("UserDatabase").Replace("$DBSERVER$", DBServer).Replace("$DATABASE$", Database).Replace("$USERID$", UserID).Replace("$PASSWORD$", Password)

		Application("ReportPath") 		= System.AppDomain.CurrentDomain.BaseDirectory() & ConfigurationManager.AppSettings("ReportPath") & "\"
		Application("DocReportPath") 	= System.AppDomain.CurrentDomain.BaseDirectory() & ConfigurationManager.AppSettings("DocReportPath") & "\"
		dsSystem.Dispose()
	End Sub

	' ==========================================
	' IFRAME KEYBOARD SHORTCUT
	' ==========================================
	Sub Application_PreRequestHandlerExecute()

		Dim page As System.Web.UI.Page

		page = TryCast(HttpContext.Current.Handler, System.Web.UI.Page)

		If page IsNot Nothing Then

			Dim script As String

			script = "document.addEventListener('keydown', function(e) {" & vbCrLf _
				   & "    if (e.altKey || e.ctrlKey) {" & vbCrLf _
				   & "        console.log(""----------SHORTCUT - PRESS----------"");" & vbCrLf _
				   & "        window.parent.postMessage({" & vbCrLf _
				   & "            type: 'IFRAME_SHORTCUT'," & vbCrLf _
				   & "            key: e.key," & vbCrLf _
				   & "            altKey: e.altKey," & vbCrLf _
				   & "            ctrlKey: e.ctrlKey," & vbCrLf _
				   & "            shiftKey: e.shiftKey," & vbCrLf _
				   & "            tagName: e.target ? e.target.tagName : ''" & vbCrLf _
				   & "        }, '*');" & vbCrLf _
				   & "    }" & vbCrLf _
				   & "});"

			page.ClientScript.RegisterClientScriptBlock( _
				page.GetType(), _
				"IframeShortcutHandler", _
				script, _
				True _
			)

		End If

	End Sub

	Sub Session_OnStart()
		Session("CompanyID") 	= "10"
		Session("UserName") 	= ""
		Session("UserId")		= ""
		Session("EModuleId")	= "0"
		Session("IsUserLogedIn")= 0
		Session("ClientIP") 	= Request.ServerVariables("REMOTE_ADDR")
		Session("CompUnitID") 	= "101"

		Session("ModuleNo") 	= ""
		Session("ModulePage") 	= ""
	End Sub

	Sub Session_OnEnd()
		AddWorkLog()
	End Sub
	
	Sub AddWorkLog()
		Dim objWorkLog As New BOUSRWorkLog
		Try
			Dim LogCode As Integer
			Dim Remark  As String

			Select Case Session("IsUserLogedIn")
				Case 0
					Remark = BOUSRWorkLog.ENDED_WITHOUT_LOGIN
					LogCode = 97
				Case 2
					Remark = BOUSRWorkLog.LOGOUT_SUCCESS
					LogCode = 98
				Case Else
					Remark = BOUSRWorkLog.SESSION_TIMEDOUT
					LogCode = 99
			End Select

			objWorkLog.Insert( _
							Application("CompanyID"), _
							Session.SessionID, _
							Session("ClientIP"), _
							Session("UserId"), _
							LogCode, _
							Remark, _
							Session("LoginIdentity") _
			)
		Catch ex As Exception
			Throw New Exception(ex.Message)
		End Try
	End Sub

</Script>