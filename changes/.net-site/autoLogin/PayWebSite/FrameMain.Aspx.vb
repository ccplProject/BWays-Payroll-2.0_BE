Imports System
Imports System.Data
Imports System.Xml
Imports System.IO
Imports System.Web.Caching
Imports System.Drawing.Imaging

Imports CCPL.AccordianMenu
Imports CCPL.WebMenu
Imports CCPL.WebCommMethods

Partial Class FrameMain
    Inherits System.Web.UI.Page

    Protected Sub Page_Load(ByVal sender As Object, ByVal e As System.EventArgs) Handles Me.Load
		Try
			Dim objMenu 		As New WebMenu()
			Dim ds 				As New DataSet
            Dim dsUser 			As New DataSet
			Dim dsCompany		As New Dataset
			Dim intModuleNo 	As Integer
			Dim objCommMethod 	As New WebCommMethods()
			Dim DsLogged 		As New DataSet()

            DsLogged = objCommMethod.UpdateTableFields(Cache.Get(Session.SessionID + "CompanyId"), "USRMSTUSERS", "IS_LOGGED = 1,LOGGED_DATE = '" & DateTime.Now.ToString("yyyyMMddHH:mm:ss") & "'", " COMPANY_ID = " & Cache.Get(Session.SessionID + "CompanyId") & " AND USER_ID = '" & Cache.Get(Session.SessionID + "UserID") & "' AND NAME = '" & Session("UserName") & "'")
            dsUser = objCommMethod.GetTableFields(Cache.Get(Session.SessionID + "CompanyId"), "USRMSTUSERS", "IMAGE", "USER_ID = '" & Cache.Get(Session.SessionID + "UserID") & "'")

			Dim qsCompanyId As String = Request.QueryString("companyId")
			If Not String.IsNullOrEmpty(qsCompanyId) AndAlso qsCompanyId <> Convert.ToString(Cache(Session.SessionID + "CompanyId")) Then
				Dim dsCompanyDetails As DataSet = objCommMethod.GetTableFields(qsCompanyId, "CNFCOMPANY", "CNFCOMPANY.* , ISNULL(CNFCOMPANY.ADDRESS1,'') + ' '+ ISNULL(CNFCOMPANY.ADDRESS2,'') + ' '+ ISNULL(CNFCOMPANY.CITY_NAME,'')+ ' '+ ISNULL(CNFCOMPANY.PINCODE,'') AS ADDRESS, CNFCOMPANY.CURRENCY, CNFCOMPANY.SHORTDATE_FORMAT","COMPANY_ID = " & qsCompanyId)
				If dsCompanyDetails.Tables.Count > 0 AndAlso dsCompanyDetails.Tables(0).Rows.Count > 0 Then
					Cache(session.sessionID + "CompanyId") 		= qsCompanyId
					If dsCompanyDetails.Tables(0).Columns.Contains("NAME") AndAlso Not IsDBNull(dsCompanyDetails.Tables(0).Rows(0).Item("NAME")) Then
						Cache(session.sessionID + "CompanyName") = dsCompanyDetails.Tables(0).Rows(0).Item("NAME")
					End If
					Cache(session.sessionID + "CompanyShortName") = dsCompanyDetails.Tables(0).Rows(0).Item("SHORT_NAME")
					Cache(session.sessionID + "CompanyAddress")   = dsCompanyDetails.Tables(0).Rows(0).Item("ADDRESS")
					Cache(session.sessionID + "CompanyPhone") 	 = "Phone No. " & dsCompanyDetails.Tables(0).Rows(0).Item("PHONE_NO")
					Cache(session.sessionID + "CompanyFax") 	     = dsCompanyDetails.Tables(0).Rows(0).Item("FAX")
					Cache(session.sessionID + "CompanyEmail") 	 = dsCompanyDetails.Tables(0).Rows(0).Item("EMAIL_ID")
					Cache(session.sessionID + "CompanyWebSite")   = dsCompanyDetails.Tables(0).Rows(0).Item("WEBSITE")
					Cache(session.sessionID + "Currency") 		 = dsCompanyDetails.Tables(0).Rows(0).Item("CURRENCY")
					Cache(session.sessionID + "DateFormat") 	 = dsCompanyDetails.Tables(0).Rows(0).Item("SHORTDATE_FORMAT")
				End If
			End If

			If Request.QueryString("ModuleNo") = "" Then
				intModuleNo = Session("ModuleNo")
			Else
				intModuleNo = Request.QueryString("ModuleNo")
			End If
			ds 	= objMenu.GetModulewiseMainMenu(Cache.Get(session.sessionID + "CompanyId"), Cache.Get(Session.SessionID + "UserID"), 99, Session("LoginIdentity"))
			'-- Accordian Menu

			AccMenu.DefaultPage 	= "Dashboard/DBReminderInfo.Aspx"
			AccMenu.ShowBWaysLogo 	= True
			AccMenu.ShowCCPLLogo 	= True

			AccMenu.CompanyNameType = AccordianMenu.EnumCompanyNameDisplayType.OnlyNameAsText
			AccMenu.CompanyName		= Cache.Get(session.sessionID + "CompanyName")

            AccMenu.CurrentUser 	= Cache.Get(Session.SessionID + "UserID")
            If Not IsDBNull(dsUser.Tables(0).Rows(0).Item("IMAGE")) Then
                AccMenu.CCPLLogoImagePath = GetImage(DirectCast(dsUser.Tables(0).Rows(0).Item("IMAGE"), Byte()))
            End If
			AccMenu.BgColor 	= "background-color: #FFFFFF"
			AccMenu.LoginTime	= DateTime.now().tostring(Cache.Get(Session.SessionID + "DateFormat")) & " " & DateTime.Now.ToShortTimeString()
			AccMenu.LoadSlideMenu(ds, phMenu)
		Catch ex as Exception
			Response.Write(ex.message)
		End Try
    End Sub

    Private Function GetImage(ByVal Logo As Byte()) As String
        Dim FileName As String = Cache.Get(Session.SessionID + "UserID") & ".png"
        Dim stream As New MemoryStream(Logo)
        Dim img As System.Drawing.Image = System.Drawing.Image.FromStream(stream)

        Using thumbnail As System.Drawing.Image = img.GetThumbnailImage(70, 60, New System.Drawing.Image.GetThumbnailImageAbort(AddressOf ThumbnailCallback), IntPtr.Zero)
            Using memoryStream As New MemoryStream()
                thumbnail.Save(memoryStream, ImageFormat.Png)
                Dim bytes As [Byte]() = New [Byte](memoryStream.Length - 1) {}
                memoryStream.Position = 0
                memoryStream.Read(bytes, 0, CInt(bytes.Length))
                Dim base64String As String = Convert.ToBase64String(bytes, 0, bytes.Length)
                thumbnail.Save(Server.MapPath("~/Images/Photo/" & FileName))
            End Using
        End Using
        Return "images/Photo/" & FileName
    End Function

    Public Function ThumbnailCallback() As Boolean
        Return False
    End Function
End Class
