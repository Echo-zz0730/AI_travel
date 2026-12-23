$(function () {
	//添加相关附件
	if ($('.article-appendixs').length > 0) {
		if ($(".article-appendixs ul li").length > 0) {
			$(".article-appendixs").fadeIn("fast");
		}
	}

	//添加相关信息
	if ($('.article-reldocuments').length > 0) {
		if ($(".article-reldocuments ul li").length > 0) {
			$(".article-reldocuments").fadeIn("fast");
		}
	}
	//调整字体大小
	$(".fontsize i").click(function () {
		var thisEle = $("#zoomcon").css("font-size");
		//parseFloat的第二个参数表示转化的进制，10就表示转为10进制
		var textFontSize = parseFloat(thisEle, 10);
		var unit = thisEle.slice(-2); //获取单位
		var cName = $(this).attr("class");
		if (cName == "l" && textFontSize < 30) {
			textFontSize += 2;
		} else if (cName == "s" && textFontSize > 12) {
			textFontSize -= 2;
		} else if (cName == "m") {
			textFontSize = 18;
		}
		//设置para的字体大小
		$("#zoomcon").css("font-size", textFontSize + unit);
		$("#zoomcon").find("*").css("font-size", textFontSize + unit);
	});

	//处理文章页计数器
	$.ajax({
		type: "POST", //用POST方式传输
		dataType: "JSON", //数据格式:JSON
		url: "/szinf/getCmsMCount/?mid=" + manuscriptId,
		success: function (data) {
			var jsonobj = data;
			$("#article-data-view").html(jsonobj.count);
		}
	});

	// 上下篇
	$('#article-data-sxp li').each(function () {
		if ($(this).find('a').length == 0) {
			$(this).remove();
		}
	})
	if ($('.article-sxp li').length == 0) {
		$('.article-sxp').hide();
	}

});