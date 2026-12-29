Imports System
Imports System.Data
Imports System.Web.UI
Imports CCPL.Security
Imports CCPL.Admin.BOUSRWorkLog
Imports System.Web.UI.WebControls
Imports System.Web.UI.HtmlControls
Imports CCPL.Admin.TableDBObj

Imports CCPL.WebMenu
Imports CCPL.WebCommMethods

Public Class Login
	Inherits System.Web.UI.Page

	Dim ObjWebComm 	As New WebCommMethods()

	Public dsLog	As New DataSet()
 	Public dsCompanyDetails	As New Dataset()

	Protected LoginIdentity	As Integer

    Protected Sub Page_Load(ByVal sender As Object, ByVal evt As EventArgs) Handles Me.Load
        Try
            Dim objWorkLog As New BOUSRWorkLog
            LoginIdentity = 0

            If IsPostBack = False Or Session("intCounter") >= 3 Then
                Session("intCounter") = 0
            End If
        Catch ex As Exception
            Response.Write(ex.Message)
        End Try
    End Sub

    Protected Sub btnEnter_Click(ByVal sender As Object, ByVal e As ImageClickEventArgs) Handles btnEnter.Click
        Try
            Dim objMenu 		As New WebMenu()
            Dim objCommMethod 	As New WebCommMethods()
            Dim objDecrypt 		As New Crypto

            Dim Ds 				As New DataSet()
            Dim dsUnitAccess 	As New DataSet()

            Ds = objMenu.GetUserInfo(Application("MasterCompanyID"), Request.Form("txtUserId"), LoginIdentity)

            If Ds.Tables(0).Rows.Count = 1 Then
                If CDbl(Ds.Tables(0).Rows(0).Item("STATUS_CODE")) = 1 Then
                    AddWorkLog(1)
                    divError.InnerHtml = "Access denied"
                    Exit Sub
                Else If CDbl(Ds.Tables(0).Rows(0).Item("STATUS_CODE")) = 2 Then
                    divError.InnerHtml = "Your User Id has been Locked, Contact your system Administrator"
                    Exit Sub
                Else If CDbl(Ds.Tables(0).Rows(0).Item("EXPIRE_DAYS")) >= 1 And CDbl(Ds.Tables(0).Rows(0).Item("EXPIRE_DAYS")) <= 3 Then
                    Session("EXPIRE_PASSWORD") = Ds.Tables(0).Rows(0).Item("EXPIRE_DAYS")
                Else If CDbl(Ds.Tables(0).Rows(0).Item("EXPIRE_DAYS")) <= 0 Then
                    AddWorkLog(3)
                    divError.InnerHtml = "Your Password is expired, Contact your system Administrator."
                    Exit Sub
                Else
                    Session("EXPIRE_PASSWORD") = Ds.Tables(0).Rows(0).Item("EXPIRE_DAYS")
                End If

                If IsDBNull(Ds.Tables(0).Rows(0).Item("PASSWORD")) And Trim(Request.Form("txtpassword")) = "" Then
                    Session("UserId") = (Request.Form("txtUserId")).ToUpper()
                    Session("UserName") = Ds.Tables(0).Rows(0).Item("NAME")
                    Session("ModuleNo") = Ds.Tables(0).Rows(0).Item("MODULE_NO")
                    Session("ModulePage") = Ds.Tables(0).Rows(0).Item("MODULE_PAGE")
                    Session("LoginIdentity") = LoginIdentity
                    AddWorkLog(0)
                    Session("intCounter") = 0
                    SerVariables()
                    RedirectToCompany()
                Else If Not IsDBNull(Ds.Tables(0).Rows(0).Item("PASSWORD")) Then
                    If objDecrypt.Decrypt3DES(Ds.Tables(0).Rows(0).Item("PASSWORD")) = Trim(Request.Form("txtpassword")) Then
                        Session("UserId") 		= (Request.Form("txtUserId")).ToUpper()
                        Session("UserName") 	= Ds.Tables(0).Rows(0).Item("NAME")
                        Session("ModuleNo") 	= Ds.Tables(0).Rows(0).Item("MODULE_NO")
                        Session("ModulePage") 	= Ds.Tables(0).Rows(0).Item("MODULE_PAGE")
                        Session("LoginIdentity")= LoginIdentity

                        AddWorkLog(0)
                        Session("intCounter") = 0
                        SerVariables()
                        RedirectToCompany()
                    Else
                        divError.InnerHtml = "Login is Incorrect1."
                        Session("intCounter") = Session("intCounter") + 1

                        If Session("intCounter") = 3 Then
                            AddWorkLog(2)
                        End If
                    End If
                End If
            Else
                divError.InnerHtml = "Login is Incorrect2"
                Session("intCounter") = Session("intCounter") + 1

                If Session("intCounter") = 3 Then
                    AddWorkLog(2)
                End If
            End If
        Catch ex As Exception
            Response.Write(ex.Message)
        End Try
    End Sub

    Protected Sub RedirectToCompany(Optional ByVal defaultPage As String = "FrameMain.Aspx")
        Dim qsCompanyId As String = Convert.ToString(Request.QueryString("companyId"))

        If Not String.IsNullOrEmpty(qsCompanyId) Then
            Response.Redirect(defaultPage & "?companyId=" & qsCompanyId, False)
        Else
            Response.Redirect(defaultPage, False)
        End If

        Context.ApplicationInstance.CompleteRequest()
    End Sub

    Protected Sub SerVariables()
        Try
            Dim strCompId As String = Convert.ToString(Request.QueryString("companyId"))
            If String.IsNullOrEmpty(strCompId) Then
                strCompId = Convert.ToString(Application("MasterCompanyID"))
            End If

			dsCompanyDetails   	= ObjWebComm.GetTableFields(Cache.Get(session.sessionID + "CompanyId"), "CNFCOMPANY", "CNFCOMPANY.* , ISNULL(CNFCOMPANY.ADDRESS1,'') + ' '+ ISNULL(CNFCOMPANY.ADDRESS2,'') + ' '+ ISNULL(CNFCOMPANY.CITY_NAME,'')+ ' '+ ISNULL(CNFCOMPANY.PINCODE,'') AS ADDRESS, CNFCOMPANY.CURRENCY, CNFCOMPANY.SHORTDATE_FORMAT","COMPANY_ID = " & strCompId)

			Cache.Add(session.sessionID + "CompanyId", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyName", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyShortName", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyAddress", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyPhone", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyFax", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyEmail", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "CompanyWebSite", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "Currency", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "DateFormat", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for
			Cache.Add(session.sessionID + "UserID", "", Nothing, DateTime.Now.AddMinutes(30), Cache.NoSlidingExpiration, CacheItemPriority.High, Nothing)	'Cache Add Methods for

			Cache(session.sessionID + "CompanyId") 		= strCompId
            If dsCompanyDetails.Tables.Count > 0 AndAlso dsCompanyDetails.Tables(0).Rows.Count > 0 Then
                If dsCompanyDetails.Tables(0).Columns.Contains("NAME") AndAlso Not IsDBNull(dsCompanyDetails.Tables(0).Rows(0).Item("NAME")) Then
                    Cache(session.sessionID + "CompanyName") = dsCompanyDetails.Tables(0).Rows(0).Item("NAME")
                Else
                    Cache(session.sessionID + "CompanyName") = Application("CompanyName")
                End If
                Cache(session.sessionID + "CompanyShortName") = dsCompanyDetails.Tables(0).Rows(0).Item("SHORT_NAME")
                Cache(session.sessionID + "CompanyAddress") = dsCompanyDetails.Tables(0).Rows(0).Item("ADDRESS")
                Cache(session.sessionID + "CompanyPhone") 	= "Phone No. " & dsCompanyDetails.Tables(0).Rows(0).Item("PHONE_NO")
                Cache(session.sessionID + "CompanyFax") 	= dsCompanyDetails.Tables(0).Rows(0).Item("FAX")
                Cache(session.sessionID + "CompanyEmail") 	= dsCompanyDetails.Tables(0).Rows(0).Item("EMAIL_ID")
                Cache(session.sessionID + "CompanyWebSite") = dsCompanyDetails.Tables(0).Rows(0).Item("WEBSITE")
                Cache(session.sessionID + "Currency") 		= dsCompanyDetails.Tables(0).Rows(0).Item("CURRENCY")
                Cache(session.sessionID + "DateFormat") 	= dsCompanyDetails.Tables(0).Rows(0).Item("SHORTDATE_FORMAT")
            Else
                Cache(session.sessionID + "CompanyName") 	= Application("CompanyName")
            End If
			Cache(session.sessionID + "UserID") 		= Session("UserID")
        Catch ex As Exception
            Response.Write(ex.Message)
        End Try
    End Sub

    Protected Sub AddWorkLog(ByVal intStatus As Integer)
        REM Dim objWorkLog As New BOUSRWorkLog
        REM Dim objMenu 	As New WebMenu()
        REM Dim objUser 	As New UsersObject()
        REM Dim dsHeader 	As New DataSet()
        REM Dim drTmp 		As DataRow

        REM Try
            REM Session("IsUserLogedIn") = 1
            REM Session("UserId") = (Request.Form("txtUserId")).ToUpper()
            REM '-- Insert Work Log
            REM Select Case intStatus
                REM Case 0
					REM objWorkLog.Insert( _
						REM Application("UserCompanyID"), _
						REM Session.SessionID, _
						REM Request.ServerVariables("REMOTE_ADDR"), _
						REM Session("UserId"), _
						REM 0, _
						REM BOWorkLog.LOGIN_SUCCESS, _
		      		REM LoginIdentity _
                    	REM )
                REM Case 1
                    REM '--Status Update
					REM objWorkLog.Insert( _
						REM Application("UserCompanyID"), _
						REM Session.SessionID, _
						REM Request.ServerVariables("REMOTE_ADDR"), _
						REM Session("UserId"), _
						REM 1, _
						REM BOWorkLog.LOGIN_UNSUCCESS, _
				REM LoginIdentity _
                    REM )
                REM Case 2
					REM dsHeader = objUser.GetDataSet(UsersObject.SP_UPD_USERS)

					REM drTmp = dsHeader.Tables(0).NewRow()
					REM objUser.AssignValue(drTmp.Item(UsersObject.COMPANY_ID), 	Application("UserCompanyID"))
					REM objUser.AssignValue(drTmp.Item(UsersObject.USER_ID), 		Session("UserId"))
					REM objUser.AssignValue(drTmp.Item(UsersObject.STATUS_CODE), 	"2")
					REM objUser.AssignValue(drTmp.Item(UsersObject.LOGIN_IDENTITY), LoginIdentity)
					REM dsHeader.Tables(0).Rows.Add(drTmp)

					REM objMenu.UpdateUsers(dsHeader)

					REM objWorkLog.Insert( _
						REM Application("UserCompanyID"), _
						REM Session.SessionID, _
						REM Request.ServerVariables("REMOTE_ADDR"), _
						REM Session("UserId"), _
						REM 2, _
						REM BOWorkLog.LOGIN_INACTIVE, _
				REM LoginIdentity _
                    	REM )
                REM Case 3
                   	 REM objWorkLog.Insert( _
						REM Application("UserCompanyID"), _
						REM Session.SessionID, _
						REM Request.ServerVariables("REMOTE_ADDR"), _
						REM Session("UserId"), _
						REM 3, _
						REM BOWorkLog.LOGIN_PASS_EXPIRE, _
				REM LoginIdentity _
                    	REM )
            REM End Select
        REM Catch ex As Exception
            REM Throw New Exception(ex.Message)
        REM End Try
    End Sub

	Public Function GetWindowName() As String
		Return Session("WindowName").ToString()
	End Function

	Protected Sub Page_UnLoad(Byval s As Object , ByVal e As EventArgs)
		Try
            dsCompanyDetails.Dispose()
		Catch ex As Exception
			Response.Write(ex.Message)
		End Try
	End Sub
End Class
